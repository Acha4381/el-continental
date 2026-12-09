import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyAction, botAction, createGame, getView, nextDeadline,
  type Action, type GameState, type GameView,
} from '@engine';
import { gameAction, rpc, supabase } from '../lib/supabase';

export interface SendResult {
  ok: boolean;
  error?: string;
}

export interface GameController {
  mode: 'solo' | 'online';
  view: GameView | null;
  /** serverNow - Date.now() → para mostrar cuentas atrás sincronizadas */
  clockOffset: number;
  online: Set<string> | null;
  send: (a: Action) => Promise<SendResult>;
  busy: boolean;
}

// ───────────────────────── MODO SOLO ─────────────────────────
const BOT_NAMES = ['Paquita', 'Manolo', 'La Lola', 'Don Tito', 'Rocío', 'Pepe', 'Carmela'];

export function useLocalGame(nickname: string, bots: number, seed?: number, turnTimeoutMs: number | null = null): GameController {
  const [state, setState] = useState<GameState>(() =>
    createGame(
      [
        { id: 'me', name: nickname || 'Tú' },
        ...Array.from({ length: bots }, (_, i) => ({ id: `bot${i}`, name: BOT_NAMES[i % BOT_NAMES.length], isBot: true })),
      ],
      { seed, turnTimeoutMs },
    ),
  );
  const ref = useRef(state);
  ref.current = state;

  const send = useCallback(async (a: Action): Promise<SendResult> => {
    const { state: next, result } = applyAction(ref.current, 'me', a, Date.now());
    if (!result.ok) return { ok: false, error: result.error };
    if (!result.noop) {
      ref.current = next;
      setState(next);
    }
    return { ok: true };
  }, []);

  // Bucle de bots + temporizadores
  useEffect(() => {
    const timers: number[] = [];
    const s = state;
    const pending = s.players.filter((p) => p.isBot && botAction(s, p.id) !== null);
    if (pending.length && s.phase !== 'roundEnd' && s.phase !== 'gameOver') {
      const inWindow = s.phase === 'window';
      const delay = inWindow ? 450 + Math.random() * 1300 : 700 + Math.random() * 500;
      timers.push(
        window.setTimeout(() => {
          const cur = ref.current;
          // en la ventana responde un bot al azar; en turno, el que juega
          const order = inWindow ? pending.slice().sort(() => Math.random() - 0.5) : pending;
          for (const p of order) {
            const act = botAction(cur, p.id);
            if (!act) continue;
            const r = applyAction(cur, p.id, act, Date.now());
            if (r.result.ok && !r.result.noop) {
              ref.current = r.state;
              setState(r.state);
              return;
            }
          }
        }, delay),
      );
    }
    const dl = nextDeadline(s);
    if (dl) {
      timers.push(
        window.setTimeout(() => {
          const r = applyAction(ref.current, 'me', { type: 'tick' }, Date.now());
          if (r.result.ok && !r.result.noop) {
            ref.current = r.state;
            setState(r.state);
          }
        }, Math.max(0, dl - Date.now()) + 30),
      );
    }
    return () => timers.forEach((t) => clearTimeout(t));
  }, [state]);

  const view = useMemo(() => getView(state, 'me'), [state]);
  return { mode: 'solo', view, clockOffset: 0, online: null, send, busy: false };
}

// ───────────────────────── MODO ONLINE ─────────────────────────
export function useOnlineGame(roomId: string, uid: string, nickname: string): GameController {
  const [view, setView] = useState<GameView | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const [online, setOnline] = useState<Set<string>>(new Set([uid]));
  const [busy, setBusy] = useState(false);
  const verRef = useRef(-1);
  const offRef = useRef<number | null>(null);

  const accept = useCallback((v: GameView | null | undefined) => {
    if (!v || v.version < verRef.current) return;
    verRef.current = v.version;
    setView(v);
    // serverNow es la hora del commit: cuanto más fresca la vista, mayor el desfase observado.
    // El máximo observado es la mejor estimación del desfase real reloj servidor - reloj local.
    const obs = v.serverNow - Date.now();
    if (offRef.current === null || obs > offRef.current) {
      offRef.current = obs;
      setClockOffset(obs);
    }
  }, []);

  const fetchView = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.from('game_views').select('view').eq('room_id', roomId).eq('user_id', uid).maybeSingle();
    if (data?.view) accept(data.view as GameView);
  }, [roomId, uid, accept]);

  // Suscripción realtime a MI vista (RLS garantiza que solo recibo la mía)
  useEffect(() => {
    if (!supabase) return;
    void fetchView();
    const ch = supabase
      .channel(`view-${roomId}-${uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_views', filter: `user_id=eq.${uid}` },
        (payload) => {
          const row = payload.new as { room_id?: string; view?: GameView };
          if (row?.room_id === roomId) accept(row.view);
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void fetchView();
      });
    // red de seguridad por si se cae el websocket
    const poll = window.setInterval(fetchView, 6000);
    return () => {
      clearInterval(poll);
      void supabase!.removeChannel(ch);
    };
  }, [roomId, uid, fetchView, accept]);

  // Presence: quién está conectado
  useEffect(() => {
    if (!supabase) return;
    const ch = supabase.channel(`presence-${roomId}`, { config: { presence: { key: uid } } });
    ch.on('presence', { event: 'sync' }, () => {
      setOnline(new Set(Object.keys(ch.presenceState())));
    }).subscribe(async (status) => {
      if (status === 'SUBSCRIBED') await ch.track({ name: nickname, at: Date.now() });
    });
    return () => {
      void supabase!.removeChannel(ch);
    };
  }, [roomId, uid, nickname]);

  const send = useCallback(
    async (a: Action): Promise<SendResult> => {
      if (a.type !== 'tick') setBusy(true);
      try {
        const r = await gameAction(roomId, a);
        if (r.view) accept(r.view);
        return { ok: r.ok, error: r.error };
      } finally {
        if (a.type !== 'tick') setBusy(false);
      }
    },
    [roomId, accept],
  );

  // Latido: el servidor sabe que sigo aquí (si dejo de mandarlo, una IA juega por mí)
  useEffect(() => {
    const beat = () => void rpc('heartbeat', { p_room: roomId }).catch(() => undefined);
    beat();
    const t = window.setInterval(beat, 8000);
    const onVis = () => { if (document.visibilityState === 'visible') beat(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [roomId]);

  // Si el jugador que debe actuar se ha ido, avisamos al servidor para que juegue su IA
  useEffect(() => {
    if (!view) return;
    const gone = (id: string) => {
      const p = view.players.find((x) => x.id === id);
      return !!p && (!p.connected || !online.has(id));
    };
    let waitingOnGone = false;
    if ((view.phase === 'draw' || view.phase === 'play') && gone(view.players[view.turnIndex].id)) waitingOnGone = true;
    if (view.phase === 'window' && view.window) {
      const w = view.window;
      waitingOnGone = view.players.some((p) => p.id !== w.discarderId && p.id !== w.nextId && !w.claims.includes(p.id) && !w.passes.includes(p.id) && gone(p.id));
    }
    if (!waitingOnGone) return;
    const t = window.setInterval(() => void send({ type: 'tick' }), 3000 + Math.random() * 1500);
    return () => clearInterval(t);
  }, [view, online, send]);

  // Ticks: cuando vence la ventana ¡PUEDO! o el tiempo de turno, alguien avisa al servidor
  useEffect(() => {
    if (!view) return;
    const dl = view.phase === 'window' ? view.window?.deadline : view.turnDeadline;
    if (!dl) return;
    const localDeadline = dl - clockOffset;
    const t = window.setTimeout(() => void send({ type: 'tick' }), Math.max(0, localDeadline - Date.now()) + 150 + Math.random() * 400);
    return () => clearTimeout(t);
  }, [view, clockOffset, send]);

  return { mode: 'online', view, clockOffset, online, send, busy };
}
