import { useCallback, useEffect, useRef, useState } from 'react';
import { MainMenu, type JoinResult } from './screens/MainMenu';
import { Lobby } from './screens/Lobby';
import { GameScreen } from './screens/GameScreen';
import { CRTOverlay } from './components/ShaderBackground';
import { TableBackground, TableFrame } from './components/TableBackground';
import { Toasts, type ToastItem } from './components/Modals';
import { useLocalGame, useOnlineGame } from './hooks/useGameController';
import { ensureSession, onlineEnabled } from './lib/supabase';

type Screen =
  | { kind: 'menu' }
  | { kind: 'solo'; bots: number; turnSec: number; frenetic: boolean; key: number }
  | { kind: 'lobby'; roomId: string; code: string; uid: string }
  | { kind: 'online'; roomId: string; code: string; uid: string };

const NICK_KEY = 'continental.nick';
const ROOM_KEY = 'continental.room';

/** ?fondo=madera muestra solo ese fondo (para ver los fondos y sacar miniaturas). */
const PREVIEW_BG = new URLSearchParams(window.location.search).get('fondo');

export default function App() {
  if (PREVIEW_BG) return <BgPreview id={PREVIEW_BG} />;
  return <MainApp />;
}

function BgPreview({ id }: { id: string }) {
  return (
    <div className="h-full relative">
      <TableBackground round={1} forceId={id} />
      <div className="absolute inset-0"><TableFrame forceId={id} /></div>
    </div>
  );
}

function MainApp() {
  const [nickname, setNick] = useState(() => localStorage.getItem(NICK_KEY) ?? '');
  const [screen, setScreen] = useState<Screen>({ kind: 'menu' });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const tid = useRef(0);

  const setNickname = (n: string) => {
    setNick(n);
    localStorage.setItem(NICK_KEY, n);
  };

  const toast = useCallback((text: string, kind: ToastItem['kind'] = 'info') => {
    const id = ++tid.current;
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  // Reconexión a la última sala online (p. ej. tras recargar la página)
  useEffect(() => {
    if (!onlineEnabled) return;
    const saved = localStorage.getItem(ROOM_KEY);
    if (!saved) return;
    const { roomId, code } = JSON.parse(saved) as { roomId: string; code: string };
    ensureSession()
      .then((uid) => setScreen({ kind: 'lobby', roomId, code, uid }))
      .catch(() => localStorage.removeItem(ROOM_KEY));
  }, []);

  const goMenu = () => {
    localStorage.removeItem(ROOM_KEY);
    setScreen({ kind: 'menu' });
  };

  const onJoined = (r: JoinResult, uid: string) => {
    localStorage.setItem(ROOM_KEY, JSON.stringify({ roomId: r.room_id, code: r.code }));
    setScreen({ kind: 'lobby', roomId: r.room_id, code: r.code, uid });
  };

  return (
    <div className="h-full w-full relative">
      {screen.kind === 'menu' && (
        <MainMenu
          nickname={nickname}
          setNickname={setNickname}
          onSolo={(bots, turnSec, frenetic) => setScreen({ kind: 'solo', bots, turnSec, frenetic, key: Date.now() })}
          onJoined={onJoined}
          toast={toast}
        />
      )}
      {screen.kind === 'solo' && <SoloGame key={screen.key} nickname={nickname} bots={screen.bots} turnSec={screen.turnSec} frenetic={screen.frenetic} onExit={goMenu} toast={toast} />}
      {screen.kind === 'lobby' && (
        <Lobby
          roomId={screen.roomId}
          uid={screen.uid}
          nickname={nickname}
          toast={toast}
          onLeave={goMenu}
          onStarted={() => setScreen({ ...screen, kind: 'online' })}
        />
      )}
      {screen.kind === 'online' && (
        <OnlineGame roomId={screen.roomId} code={screen.code} uid={screen.uid} nickname={nickname} onExit={goMenu} toast={toast} />
      )}
      <Toasts items={toasts} />
      <CRTOverlay />
    </div>
  );
}

function SoloGame({ nickname, bots, turnSec, frenetic, onExit, toast }: { nickname: string; bots: number; turnSec: number; frenetic: boolean; onExit: () => void; toast: (t: string, k?: ToastItem['kind']) => void }) {
  // ?seed=123 en la URL → reparto reproducible (útil para probar)
  const seed = Number(new URLSearchParams(window.location.search).get('seed')) || undefined;
  const ctrl = useLocalGame(nickname.trim() || 'Tú', bots, seed, turnSec > 0 ? turnSec * 1000 : null, frenetic || new URLSearchParams(window.location.search).has('frenetico'));
  return <GameScreen ctrl={ctrl} onExit={onExit} toast={toast} />;
}

function OnlineGame(props: { roomId: string; code: string; uid: string; nickname: string; onExit: () => void; toast: (t: string, k?: ToastItem['kind']) => void }) {
  const ctrl = useOnlineGame(props.roomId, props.uid, props.nickname);
  return <GameScreen ctrl={ctrl} onExit={props.onExit} toast={props.toast} roomCode={props.code} />;
}
