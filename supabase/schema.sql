-- ═══════════════════════════════════════════════════════════════════
--  EL CONTINENTAL · Esquema Supabase (pegar entero en SQL Editor → Run)
--  · Salas públicas / privadas (contraseña con bcrypt)
--  · Estado de partida PRIVADO (solo service_role / Edge Function)
--  · Vista por jugador (game_views) con RLS: cada uno solo ve SU mano
--  · RPCs security definer para lobby; la lógica de juego la aplica la
--    Edge Function "game-action" (motor TS autoritativo) y guarda con
--    commit_game() mediante compare-and-swap de versión.
--  Es idempotente: puedes volver a ejecutarlo sin romper nada.
-- ═══════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto with schema extensions;

-- ── TABLAS ─────────────────────────────────────────────────────────
create table if not exists public.rooms (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-Z0-9]{4,6}$'),
  is_public   boolean not null default true,
  host_id     uuid not null,
  status      text not null default 'lobby' check (status in ('lobby','playing','finished')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Tiempo por turno elegido por el anfitrión (segundos; 0 = sin límite)
alter table public.rooms add column if not exists turn_seconds int not null default 90;
alter table public.rooms drop constraint if exists rooms_turn_seconds_chk;
alter table public.rooms add constraint rooms_turn_seconds_chk check (turn_seconds = 0 or turn_seconds between 15 and 600);
-- Modo Frenético: un modificador al azar en cada ronda
alter table public.rooms add column if not exists frenetic boolean not null default false;

create table if not exists public.room_secrets (
  room_id       uuid primary key references public.rooms(id) on delete cascade,
  password_hash text
);

create table if not exists public.room_players (
  room_id    uuid not null references public.rooms(id) on delete cascade,
  user_id    uuid not null,
  nickname   text not null check (char_length(nickname) between 1 and 16),
  seat       int  not null check (seat between 0 and 7),
  joined_at  timestamptz not null default now(),
  primary key (room_id, user_id),
  unique (room_id, seat)
);
create index if not exists room_players_user_idx on public.room_players(user_id);

create table if not exists public.game_states (
  room_id    uuid primary key references public.rooms(id) on delete cascade,
  state      jsonb not null,
  version    int  not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.game_views (
  room_id    uuid not null references public.rooms(id) on delete cascade,
  user_id    uuid not null,
  view       jsonb not null,
  version    int  not null,
  updated_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index if not exists game_views_user_idx on public.game_views(user_id);

-- Latido de cada jugador (para saber quién sigue conectado y meter una IA si alguien se va)
create table if not exists public.room_presence (
  room_id   uuid not null references public.rooms(id) on delete cascade,
  user_id   uuid not null,
  last_seen timestamptz not null default now(),
  primary key (room_id, user_id)
);

-- ── RLS ────────────────────────────────────────────────────────────
alter table public.rooms         enable row level security;
alter table public.room_secrets  enable row level security;  -- sin políticas: nadie lo lee
alter table public.room_players  enable row level security;
alter table public.game_states   enable row level security;  -- sin políticas: solo service_role
alter table public.game_views    enable row level security;
alter table public.room_presence enable row level security;  -- sin políticas: solo vía RPC / service_role

create or replace function public.is_room_member(p_room uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.room_players where room_id = p_room and user_id = auth.uid());
$$;

drop policy if exists rooms_select on public.rooms;
create policy rooms_select on public.rooms for select to authenticated
  using (is_public or public.is_room_member(id));

drop policy if exists room_players_select on public.room_players;
create policy room_players_select on public.room_players for select to authenticated
  using (public.is_room_member(room_id));

drop policy if exists game_views_select on public.game_views;
create policy game_views_select on public.game_views for select to authenticated
  using (user_id = auth.uid());

-- Nadie escribe directamente: solo a través de las funciones de abajo.
revoke insert, update, delete on public.rooms, public.room_players, public.room_secrets,
  public.game_states, public.game_views from anon, authenticated;
revoke all on public.room_presence from anon, authenticated;
revoke select on public.room_secrets, public.game_states from anon, authenticated;

-- ── UTILIDADES ─────────────────────────────────────────────────────
create or replace function public._gen_room_code()
returns text language plpgsql as $$
declare c text; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ';
begin
  loop
    c := '';
    for i in 1..4 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.rooms where code = c);
  end loop;
  return c;
end $$;

create or replace function public._clean_nick(p text)
returns text language sql immutable as $$
  select left(coalesce(nullif(btrim(p), ''), 'Jugador'), 16);
$$;

-- Borra salas abandonadas (lobby > 3 h o cualquier sala > 24 h)
create or replace function public._cleanup_rooms()
returns void language sql security definer set search_path = public as $$
  delete from public.rooms
  where (status = 'lobby' and updated_at < now() - interval '3 hours')
     or updated_at < now() - interval '24 hours';
$$;

-- Saca al usuario de cualquier sala en lobby (para no estar en dos a la vez)
create or replace function public._leave_lobbies(p_uid uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select rp.room_id from public.room_players rp
           join public.rooms ro on ro.id = rp.room_id
           where rp.user_id = p_uid and ro.status = 'lobby' loop
    perform public.leave_room(r.room_id);
  end loop;
end $$;

-- ── RPCs DE LOBBY ──────────────────────────────────────────────────
create or replace function public.create_room(
  p_nickname text, p_public boolean default true, p_code text default null, p_password text default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); rid uuid; c text;
begin
  if uid is null then raise exception 'No autenticado'; end if;
  if not p_public and coalesce(length(p_password), 0) < 3 then
    raise exception 'La contraseña debe tener al menos 3 caracteres';
  end if;
  perform public._cleanup_rooms();
  perform public._leave_lobbies(uid);
  c := upper(nullif(btrim(coalesce(p_code, '')), ''));
  if c is null then
    c := public._gen_room_code();
  elsif c !~ '^[A-Z0-9]{4,6}$' then
    raise exception 'El código debe tener 4-6 letras/números';
  elsif exists (select 1 from public.rooms where code = c) then
    raise exception 'Ese código de sala ya existe';
  end if;
  insert into public.rooms(code, is_public, host_id) values (c, p_public, uid) returning id into rid;
  insert into public.room_secrets(room_id, password_hash)
    values (rid, case when p_public then null else crypt(p_password, gen_salt('bf')) end);
  insert into public.room_players(room_id, user_id, nickname, seat) values (rid, uid, public._clean_nick(p_nickname), 0);
  return json_build_object('room_id', rid, 'code', c);
end $$;

create or replace function public.join_room(p_code text, p_password text default null, p_nickname text default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); r public.rooms; h text; n int; free_seat int;
begin
  if uid is null then raise exception 'No autenticado'; end if;
  select * into r from public.rooms where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'La sala no existe'; end if;
  if exists (select 1 from public.room_players where room_id = r.id and user_id = uid) then
    return json_build_object('room_id', r.id, 'code', r.code);   -- reconexión
  end if;
  if r.status <> 'lobby' then raise exception 'La partida ya ha empezado'; end if;
  if not r.is_public then
    select password_hash into h from public.room_secrets where room_id = r.id;
    if h is null or crypt(coalesce(p_password, ''), h) <> h then raise exception 'Contraseña incorrecta'; end if;
  end if;
  select count(*) into n from public.room_players where room_id = r.id;
  if n >= 8 then raise exception 'La sala está llena (8/8)'; end if;
  perform public._leave_lobbies(uid);
  select min(s) into free_seat from generate_series(0, 7) s
    where s not in (select seat from public.room_players where room_id = r.id);
  insert into public.room_players(room_id, user_id, nickname, seat)
    values (r.id, uid, public._clean_nick(p_nickname), free_seat);
  update public.rooms set updated_at = now() where id = r.id;
  return json_build_object('room_id', r.id, 'code', r.code);
end $$;

create or replace function public.quick_match(p_nickname text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); rid uuid; c text;
begin
  if uid is null then raise exception 'No autenticado'; end if;
  perform public._cleanup_rooms();
  select r.id, r.code into rid, c
  from public.rooms r
  where r.is_public and r.status = 'lobby'
    and (select count(*) from public.room_players p where p.room_id = r.id) < 8
    and not exists (select 1 from public.room_players p where p.room_id = r.id and p.user_id = uid)
  order by (select count(*) from public.room_players p where p.room_id = r.id) desc, r.created_at
  limit 1;
  if rid is null then
    return public.create_room(p_nickname, true, null, null);
  end if;
  return public.join_room(c, null, p_nickname);
end $$;

create or replace function public.leave_room(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.rooms; next_host uuid;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found or r.status <> 'lobby' then return; end if;  -- en partida no se abandona (auto-juego)
  delete from public.room_players where room_id = p_room and user_id = uid;
  if not exists (select 1 from public.room_players where room_id = p_room) then
    delete from public.rooms where id = p_room;
    return;
  end if;
  if r.host_id = uid then
    select user_id into next_host from public.room_players where room_id = p_room order by seat limit 1;
    update public.rooms set host_id = next_host, updated_at = now() where id = p_room;
  else
    update public.rooms set updated_at = now() where id = p_room;
  end if;
end $$;

-- Ajustes de sala (solo anfitrión y solo en el lobby)
create or replace function public.set_room_settings(p_room uuid, p_turn_seconds int)
returns void language plpgsql security definer set search_path = public as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then raise exception 'La sala no existe'; end if;
  if r.host_id <> auth.uid() then raise exception 'Solo el anfitrión puede cambiar los ajustes'; end if;
  if r.status <> 'lobby' then raise exception 'La partida ya ha empezado'; end if;
  if not (p_turn_seconds = 0 or p_turn_seconds between 15 and 600) then raise exception 'Tiempo de turno no válido'; end if;
  update public.rooms set turn_seconds = p_turn_seconds, updated_at = now() where id = p_room;
end $$;

-- Modo Frenético (solo anfitrión y solo en el lobby)
create or replace function public.set_room_mode(p_room uuid, p_frenetic boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then raise exception 'La sala no existe'; end if;
  if r.host_id <> auth.uid() then raise exception 'Solo el anfitrión puede cambiar los ajustes'; end if;
  if r.status <> 'lobby' then raise exception 'La partida ya ha empezado'; end if;
  update public.rooms set frenetic = coalesce(p_frenetic, false), updated_at = now() where id = p_room;
end $$;

create or replace function public.list_public_rooms()
returns table(room_id uuid, code text, host_name text, players int, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.code,
         (select nickname from public.room_players p where p.room_id = r.id and p.user_id = r.host_id),
         (select count(*)::int from public.room_players p where p.room_id = r.id),
         r.created_at
  from public.rooms r
  where r.is_public and r.status = 'lobby'
    and r.updated_at > now() - interval '3 hours'
    and (select count(*) from public.room_players p where p.room_id = r.id) between 1 and 7
  order by r.created_at desc
  limit 30;
$$;

-- Latido: cada cliente lo llama cada pocos segundos mientras está en la sala
create or replace function public.heartbeat(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_room_member(p_room) then return; end if;
  insert into public.room_presence(room_id, user_id, last_seen) values (p_room, auth.uid(), now())
  on conflict (room_id, user_id) do update set last_seen = now();
end $$;

-- ── COMMIT AUTORITATIVO (solo Edge Function con service_role) ───────
-- Compare-and-swap: solo guarda si la versión no ha cambiado entretanto.
create or replace function public.commit_game(
  p_room uuid, p_expected int, p_state jsonb, p_views jsonb, p_status text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare v int := (p_state->>'version')::int; k text; n int;
begin
  if p_expected < 0 then
    insert into public.game_states(room_id, state, version) values (p_room, p_state, v)
    on conflict (room_id) do nothing;
  else
    update public.game_states set state = p_state, version = v, updated_at = now()
    where room_id = p_room and version = p_expected;
  end if;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;

  for k in select jsonb_object_keys(p_views) loop
    insert into public.game_views(room_id, user_id, view, version, updated_at)
    values (p_room, k::uuid, p_views->k, v, now())
    on conflict (room_id, user_id) do update set view = excluded.view, version = excluded.version, updated_at = now();
  end loop;

  update public.rooms set updated_at = now(), status = coalesce(p_status, status) where id = p_room;
  return true;
end $$;

-- ── PERMISOS DE EJECUCIÓN ──────────────────────────────────────────
revoke all on function public.commit_game(uuid, int, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.commit_game(uuid, int, jsonb, jsonb, text) to service_role;
revoke all on function public._leave_lobbies(uuid) from public, anon, authenticated;
revoke all on function public._cleanup_rooms() from public, anon, authenticated;
revoke all on function public._gen_room_code() from public, anon, authenticated;

grant execute on function public.create_room(text, boolean, text, text) to authenticated;
grant execute on function public.join_room(text, text, text) to authenticated;
grant execute on function public.quick_match(text) to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.set_room_settings(uuid, int) to authenticated;
grant execute on function public.set_room_mode(uuid, boolean) to authenticated;
grant execute on function public.heartbeat(uuid) to authenticated;
grant execute on function public.list_public_rooms() to authenticated;
grant execute on function public.is_room_member(uuid) to authenticated;

-- ── PERMISOS EXPLÍCITOS DE TABLAS ──────────────────────────────────
-- (necesarios si el proyecto se creó sin "Grant API access to new tables automatically")
grant usage on schema public to anon, authenticated, service_role;
grant select on public.rooms, public.room_players, public.game_views to authenticated;
grant all on public.rooms, public.room_players, public.room_secrets, public.game_states, public.game_views, public.room_presence to service_role;
grant execute on function public.is_room_member(uuid) to service_role;

-- ── REALTIME ───────────────────────────────────────────────────────
do $$
begin
  begin alter publication supabase_realtime add table public.rooms;        exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.room_players; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.game_views;   exception when duplicate_object then null; end;
end $$;
