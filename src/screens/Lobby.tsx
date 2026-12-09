import { motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Copy, Crown, Globe, Lock, LogOut, Play } from 'lucide-react';
import { decksForPlayers, MAX_PLAYERS, MIN_PLAYERS } from '@engine';
import { ArcadeButton } from '../components/ArcadeButton';
import { Avatar } from '../components/Table';
import { TurnTimePicker } from '../components/TurnTimePicker';
import { FreneticToggle } from '../components/Frenetic';
import { ShaderBackground } from '../components/ShaderBackground';
import { gameAction, rpc, supabase, type PlayerRow, type RoomRow } from '../lib/supabase';
import { sfx } from '../lib/audio';

interface Props {
  roomId: string;
  uid: string;
  nickname: string;
  onStarted: () => void;
  onLeave: () => void;
  toast: (text: string, kind?: 'error' | 'info' | 'ok') => void;
}

export function Lobby({ roomId, uid, nickname, onStarted, onLeave, toast }: Props) {
  const [room, setRoom] = useState<RoomRow | null>(null);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [starting, setStarting] = useState(false);
  const chRef = useRef<RealtimeChannel | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const [{ data: r }, { data: p }] = await Promise.all([
      supabase.from('rooms').select('id, code, is_public, host_id, status, turn_seconds, frenetic').eq('id', roomId).maybeSingle(),
      supabase.from('room_players').select('room_id, user_id, nickname, seat').eq('room_id', roomId).order('seat'),
    ]);
    if (!r) {
      toast('La sala ya no existe', 'error');
      onLeave();
      return;
    }
    setRoom(r as RoomRow);
    setPlayers((p ?? []) as PlayerRow[]);
    if (r.status !== 'lobby') onStarted();
  }, [roomId]);

  useEffect(() => {
    if (!supabase) return;
    void load();
    // cambios en la sala y jugadores + presence + "ping" por broadcast al salir
    const ch = supabase
      .channel(`lobby-${roomId}`, { config: { presence: { key: uid } } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_players', filter: `room_id=eq.${roomId}` }, () => void load())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, () => void load())
      .on('broadcast', { event: 'refresh' }, () => void load())
      .on('presence', { event: 'sync' }, () => setOnline(new Set(Object.keys(ch.presenceState()))))
      .on('presence', { event: 'join' }, () => { sfx.play('draw'); void load(); })
      .subscribe(async (s) => {
        if (s === 'SUBSCRIBED') {
          await ch.track({ name: nickname });
          await ch.send({ type: 'broadcast', event: 'refresh', payload: {} });
        }
      });
    chRef.current = ch;
    const poll = setInterval(load, 4000);
    const beat = () => void rpc('heartbeat', { p_room: roomId }).catch(() => undefined);
    beat();
    const hb = setInterval(beat, 8000);
    return () => {
      clearInterval(poll);
      clearInterval(hb);
      void supabase!.removeChannel(ch);
    };
  }, [roomId, uid, nickname, load]);

  const leave = async () => {
    try {
      await rpc('leave_room', { p_room: roomId });
      await chRef.current?.send({ type: 'broadcast', event: 'refresh', payload: {} });
    } catch { /* ignore */ }
    onLeave();
  };

  const start = async () => {
    setStarting(true);
    const r = await gameAction(roomId, { type: 'start' });
    setStarting(false);
    if (!r.ok) {
      sfx.play('error');
      toast(r.error ?? 'No se pudo iniciar', 'error');
      return;
    }
    onStarted();
  };

  const setTurn = async (sec: number) => {
    if (!room) return;
    setRoom({ ...room, turn_seconds: sec }); // optimista
    try {
      await rpc('set_room_settings', { p_room: roomId, p_turn_seconds: sec });
      await chRef.current?.send({ type: 'broadcast', event: 'refresh', payload: {} });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error');
      void load();
    }
  };

  const setFrenetic = async (v: boolean) => {
    if (!room) return;
    setRoom({ ...room, frenetic: v }); // optimista
    try {
      await rpc('set_room_mode', { p_room: roomId, p_frenetic: v });
      await chRef.current?.send({ type: 'broadcast', event: 'refresh', payload: {} });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error');
      void load();
    }
  };

  const isHost = room?.host_id === uid;
  const n = players.length;
  const decks = decksForPlayers(Math.max(n, 1));

  return (
    <div className="h-full grid place-items-center">
      <ShaderBackground round={0} />
      <div className="panel p-6 w-[680px] flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <div>
            <div className="font-pixel text-[14px] text-white/60 flex items-center gap-2">
              {room?.is_public ? <><Globe size={12} /> SALA PÚBLICA</> : <><Lock size={12} /> SALA PRIVADA</>}
            </div>
            <div className="font-pixel text-[56px] text-[#f5c542] chroma tracking-[0.2em] mt-2">{room?.code ?? '····'}</div>
          </div>
          <button
            className="panel px-3 py-2 text-[14px] flex items-center gap-2 hover:bg-white/10"
            onClick={() => { void navigator.clipboard?.writeText(room?.code ?? ''); toast('Código copiado', 'ok'); }}
          >
            <Copy size={14} /> Copiar
          </button>
          <div className="flex-1" />
          <div className="text-right">
            <div className="font-pixel text-[14px] text-white/60">JUGADORES</div>
            <div className="font-pixel text-[37px] chroma">{n}<span className="text-[11px] text-white/50">/{MAX_PLAYERS}</span></div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3">
          {Array.from({ length: MAX_PLAYERS }).map((_, i) => {
            const p = players[i];
            return (
              <motion.div
                key={p?.user_id ?? `empty${i}`}
                initial={p ? { scale: 0.6, rotate: -8 } : false}
                animate={{ scale: 1, rotate: 0 }}
                className={`h-28 rounded-lg border-2 flex flex-col items-center justify-center gap-2 ${p ? 'bg-black/40 border-ink-600' : 'border-dashed border-white/10'}`}
              >
                {p ? (
                  <>
                    <div className="relative">
                      <Avatar name={p.nickname} seat={p.seat} size={44} />
                      <span className={`absolute -bottom-1 -right-1 w-3 h-3 rounded-full border-2 border-black ${online.has(p.user_id) ? 'bg-chip-green' : 'bg-white/30'}`} />
                    </div>
                    <div className="text-[15px] flex items-center gap-1 max-w-full px-1 truncate">
                      {room?.host_id === p.user_id && <Crown size={13} className="text-[#f5c542] shrink-0" />}
                      <span className="truncate">{p.nickname}</span>
                    </div>
                  </>
                ) : (
                  <span className="font-pixel text-[12px] text-white/20">LIBRE</span>
                )}
              </motion.div>
            );
          })}
        </div>

        <div className="panel-inset p-3 text-[16px] flex items-center justify-between">
          <span className="text-white/70">Barajas: 1 de 54 cartas por cada 2 jugadores</span>
          <span className="font-pixel text-[17px] text-[#f5c542]">{decks} × 54 = {decks * 54} cartas</span>
        </div>

        <div className="panel-inset p-3">
          <TurnTimePicker value={room?.turn_seconds ?? 90} onChange={setTurn} editable={isHost} />
          {(room?.turn_seconds ?? 90) === 0 && (
            <div className="text-[13px] text-white/50 mt-1">Sin límite: si alguien se desconecta en su turno, la mesa espera a que vuelva.</div>
          )}
          {(room?.turn_seconds ?? 90) > 0 && (
            <div className="text-[13px] text-white/50 mt-1">Si se agota el tiempo, el juego roba y descarta automáticamente por ese jugador.</div>
          )}
        </div>

        <FreneticToggle value={!!room?.frenetic} onChange={isHost ? (v) => void setFrenetic(v) : undefined} disabled={!isHost} />

        <div className="flex gap-3">
          <ArcadeButton color="gray" onClick={leave}><LogOut size={14} />Salir</ArcadeButton>
          <div className="flex-1" />
          {isHost ? (
            <ArcadeButton color="green" size="lg" onClick={start} disabled={n < MIN_PLAYERS || starting}>
              <Play size={16} />{n < MIN_PLAYERS ? 'Esperando jugadores…' : 'Iniciar partida'}
            </ArcadeButton>
          ) : (
            <div className="font-pixel text-[16px] text-white/60 self-center animate-pulse">Esperando al anfitrión…</div>
          )}
        </div>
      </div>
    </div>
  );
}
