// ═══════════════════════════════════════════════════════════════════
//  Edge Function "game-action" · Árbitro autoritativo de El Continental
//  POST { roomId, action }   (Authorization: Bearer <jwt del jugador>)
//  - action.type === 'start'  → reparte y crea la partida (solo anfitrión)
//  - resto de acciones        → motor compartido + commit CAS en Postgres
//  Las manos nunca salen del servidor salvo en la vista de su dueño.
// ═══════════════════════════════════════════════════════════════════
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  applyAction,
  createGame,
  getView,
  MIN_PLAYERS,
  runAbsentBots,
  type Action,
  type GameState,
} from '../_shared/engine/index.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

interface Member {
  user_id: string;
  nickname: string;
  seat: number;
}

const ACTIONS = new Set([
  'drawDeck', 'drawDiscard', 'layDown', 'attach', 'swapJoker', 'discard', 'puedo', 'pass', 'nextRound', 'tick',
]);

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function allViews(state: GameState, now: number) {
  const views: Record<string, unknown> = {};
  for (const p of state.players) views[p.id] = getView(state, p.id, now);
  return views;
}

/** Jugadores sin latido reciente (>25 s): una IA juega por ellos hasta que vuelvan. */
const ABSENT_AFTER_MS = 25_000;
async function absentPlayers(roomId: string, memberIds: string[], caller: string, now: number): Promise<Set<string>> {
  const { data } = await admin.from('room_presence').select('user_id, last_seen').eq('room_id', roomId);
  const seen = new Map<string, number>((data ?? []).map((r: { user_id: string; last_seen: string }) => [r.user_id, Date.parse(r.last_seen)]));
  const out = new Set<string>();
  for (const id of memberIds) {
    if (id === caller) continue; // quien hace la acción está claramente conectado
    const t = seen.get(id);
    if (!t || now - t > ABSENT_AFTER_MS) out.add(id);
  }
  return out;
}

async function commit(roomId: string, expected: number, state: GameState, status: string | null) {
  const { data, error } = await admin.rpc('commit_game', {
    p_room: roomId,
    p_expected: expected,
    p_state: state,
    p_views: allViews(state, state.updatedAt),
    p_status: status,
  });
  if (error) throw error;
  return data === true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'Método no permitido' }, 405);

  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: auth, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !auth?.user) return json({ ok: false, error: 'No autenticado' }, 401);
    const uid = auth.user.id;

    const body = await req.json().catch(() => null);
    const roomId: string | undefined = body?.roomId;
    const action = body?.action as (Action | { type: 'start' }) | undefined;
    if (!roomId || !action?.type) return json({ ok: false, error: 'Petición inválida' }, 400);

    const { data: members, error: mErr } = await admin
      .from('room_players')
      .select('user_id, nickname, seat')
      .eq('room_id', roomId)
      .order('seat');
    if (mErr) throw mErr;
    const members_: Member[] = (members ?? []) as Member[];
    if (!members_.some((m) => m.user_id === uid)) return json({ ok: false, error: 'No perteneces a esta sala' }, 403);

    // ── INICIAR PARTIDA ──
    if (action.type === 'start') {
      const { data: room, error: rErr } = await admin.from('rooms').select('host_id, status, turn_seconds, frenetic').eq('id', roomId).single();
      if (rErr) throw rErr;
      if (room.host_id !== uid) return json({ ok: false, error: 'Solo el anfitrión puede iniciar' }, 403);
      if (room.status !== 'lobby') return json({ ok: false, error: 'La partida ya empezó' }, 409);
      if (members_.length < MIN_PLAYERS) return json({ ok: false, error: 'Hacen falta al menos 2 jugadores' }, 400);
      const state = createGame(
        members_.map((m) => ({ id: m.user_id, name: m.nickname })),
        { turnTimeoutMs: room.turn_seconds > 0 ? room.turn_seconds * 1000 : null, now: Date.now(), frenetic: !!room.frenetic },
      );
      const ok = await commit(roomId, -1, state, 'playing');
      if (!ok) return json({ ok: false, error: 'La partida ya existía' }, 409);
      return json({ ok: true, view: getView(state, uid) });
    }

    if (!ACTIONS.has(action.type)) return json({ ok: false, error: 'Acción desconocida' }, 400);

    // ── ACCIÓN DE JUEGO (con reintento optimista) ──
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: row, error: gErr } = await admin
        .from('game_states')
        .select('state, version')
        .eq('room_id', roomId)
        .single();
      if (gErr) throw gErr;
      const now = Date.now();
      const applied = applyAction(row.state as GameState, uid, action as Action, now);
      const result = applied.result;
      if (!result.ok) return json({ ok: false, error: result.error });
      // IA sustituta para quien se haya ido
      const absent = await absentPlayers(roomId, members_.map((m) => m.user_id), uid, now);
      const bots = runAbsentBots(applied.state, absent, now);
      if (result.noop && !bots.changed) return json({ ok: true, noop: true });
      const state = bots.changed ? { ...bots.state, version: (row.state as GameState).version + 1, updatedAt: now } : applied.state;
      const status = state.phase === 'gameOver' ? 'finished' : null;
      if (await commit(roomId, row.version, state, status)) {
        return json({ ok: true, events: result.events, view: getView(state, uid, now) });
      }
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 80));
    }
    return json({ ok: false, error: 'Mucho tráfico en la mesa, reintenta' }, 409);
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: e instanceof Error ? e.message : 'Error interno' }, 500);
  }
});
