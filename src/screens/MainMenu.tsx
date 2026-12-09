import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Bot, Globe, Lock, RefreshCw, Users, Zap, HelpCircle, Settings } from 'lucide-react';
import type { Card } from '@engine';
import { ArcadeButton } from '../components/ArcadeButton';
import { PlayingCard } from '../components/PlayingCard';
import { HelpModal } from '../components/Modals';
import { TurnTimePicker } from '../components/TurnTimePicker';
import { FreneticToggle } from '../components/Frenetic';
import { SettingsModal } from '../components/SettingsModal';
import { ShaderBackground } from '../components/ShaderBackground';
import { onlineEnabled, rpc, ensureSession, type PublicRoom } from '../lib/supabase';
import { sfx } from '../lib/audio';

export type JoinResult = { room_id: string; code: string };

interface Props {
  nickname: string;
  setNickname: (n: string) => void;
  onSolo: (bots: number, turnSec: number, frenetic: boolean) => void;
  onJoined: (r: JoinResult, uid: string) => void;
  toast: (text: string, kind?: 'error' | 'info' | 'ok') => void;
}

const DECOR: Card[] = [
  { id: 'd1', rank: 1, suit: 'S' },
  { id: 'd2', rank: 0, suit: 'X' },
  { id: 'd3', rank: 13, suit: 'H' },
  { id: 'd4', rank: 7, suit: 'D' },
  { id: 'd5', rank: 11, suit: 'C' },
];

type Tab = 'public' | 'private' | 'solo';

export function MainMenu({ nickname, setNickname, onSolo, onJoined, toast }: Props) {
  const [tab, setTab] = useState<Tab>(onlineEnabled ? 'public' : 'solo');
  const [bots, setBots] = useState(3);
  const [soloTurn, setSoloTurn] = useState(0);
  const [soloFrenetic, setSoloFrenetic] = useState(false);
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [loading, setLoading] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [privMode, setPrivMode] = useState<'join' | 'create'>('join');
  const [help, setHelp] = useState(false);
  const [settings, setSettings] = useState(false);

  const nick = nickname.trim();
  const needNick = () => {
    if (!nick) {
      toast('Escribe tu nickname primero', 'error');
      sfx.play('error');
      return true;
    }
    return false;
  };

  const withSession = async (fn: (uid: string) => Promise<void>) => {
    if (needNick()) return;
    setLoading(true);
    try {
      const uid = await ensureSession();
      await fn(uid);
    } catch (e) {
      sfx.play('error');
      toast(e instanceof Error ? e.message : 'Error de conexión', 'error');
    } finally {
      setLoading(false);
    }
  };

  const refresh = async () => {
    if (!onlineEnabled) return;
    try {
      await ensureSession();
      setRooms(await rpc<PublicRoom[]>('list_public_rooms'));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar la lista', 'error');
    }
  };

  useEffect(() => {
    if (tab !== 'public') return;
    void refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [tab]);

  const quick = () => withSession(async (uid) => onJoined(await rpc<JoinResult>('quick_match', { p_nickname: nick }), uid));
  const createPublic = () => withSession(async (uid) => onJoined(await rpc<JoinResult>('create_room', { p_nickname: nick, p_public: true }), uid));
  const joinPublic = (c: string) => withSession(async (uid) => onJoined(await rpc<JoinResult>('join_room', { p_code: c, p_password: null, p_nickname: nick }), uid));
  const privateGo = () =>
    withSession(async (uid) => {
      if (privMode === 'create') {
        if (password.length < 3) throw new Error('La contraseña debe tener al menos 3 caracteres');
        onJoined(await rpc<JoinResult>('create_room', { p_nickname: nick, p_public: false, p_code: code || null, p_password: password }), uid);
      } else {
        if (!code) throw new Error('Introduce el código de sala');
        onJoined(await rpc<JoinResult>('join_room', { p_code: code, p_password: password, p_nickname: nick }), uid);
      }
    });

  return (
    <div className="h-full w-full flex flex-col items-center justify-center gap-[min(1.5rem,2.5vh)] relative overflow-x-hidden overflow-y-auto py-3">
      <ShaderBackground round={0} />

      {/* cartas flotantes decorativas */}
      {DECOR.map((c, i) => (
        <div
          key={c.id}
          className="absolute animate-floaty opacity-80"
          style={{ left: `${[8, 84, 14, 78, 46][i]}%`, top: `${[18, 22, 68, 70, 8][i]}%`, ['--r' as string]: `${[-14, 12, 9, -10, 4][i]}deg`, animationDelay: `${i * 0.7}s` }}
        >
          <PlayingCard card={c} size="lg" />
        </div>
      ))}

      <div className="absolute top-4 right-4 flex gap-2 z-10">
        <button className="panel w-10 h-10 grid place-items-center hover:bg-white/10" onClick={() => setSettings(true)} title="Ajustes: reverso y sonido">
          <Settings size={18} />
        </button>
        <button className="panel w-10 h-10 grid place-items-center hover:bg-white/10" onClick={() => setHelp(true)}>
          <HelpCircle size={18} />
        </button>
      </div>

      <motion.img
        src="/logo-continental.png"
        alt="El Continental"
        draggable={false}
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1, rotate: [-1.5, 1.5, -1.5] }}
        transition={{ rotate: { repeat: Infinity, duration: 6, ease: 'easeInOut' }, default: { type: 'spring', stiffness: 160 } }}
        className="w-auto h-[min(24vh,200px)] rounded-2xl z-10 select-none drop-shadow-[0_10px_20px_rgba(0,0,0,.6)]"
      />
      <p className="text-[20px] font-semibold tracking-wide text-white/85 -mt-2 z-10">7 rondas · 2–8 jugadores · ¡PUEDO!</p>

      <div className="panel p-5 w-[560px] z-10 flex flex-col gap-4">
        <label className="flex items-center gap-3">
          <span className="font-pixel text-[16px] text-white/70 w-24">NICKNAME</span>
          <input
            value={nickname}
            maxLength={16}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="Tu nombre"
            className="flex-1 bg-black/50 border-2 border-ink-600 rounded-md px-3 py-1.5 text-[19px] outline-none focus:border-[#f5c542]"
          />
        </label>

        <div className="grid grid-cols-3 gap-2">
          {([
            ['public', 'Pública', Globe],
            ['private', 'Privada', Lock],
            ['solo', 'Solo vs IA', Bot],
          ] as const).map(([k, label, Icon]) => (
            <button
              key={k}
              onClick={() => { sfx.play('click'); setTab(k); }}
              className={`font-pixel text-[16px] py-2.5 rounded-md border-2 flex items-center justify-center gap-2 transition-colors ${
                tab === k ? 'bg-[#f5c542] text-ink-900 border-[#9b7a17]' : 'bg-black/30 border-ink-600 hover:bg-white/10'
              } ${k !== 'solo' && !onlineEnabled ? 'opacity-40' : ''}`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>

        {tab !== 'solo' && !onlineEnabled && (
          <div className="panel-inset p-3 text-[15px] text-white/70 leading-tight">
            El modo online necesita configurar Supabase (<code className="text-[#f5c542]">VITE_SUPABASE_URL</code> y{' '}
            <code className="text-[#f5c542]">VITE_SUPABASE_ANON_KEY</code>). Mira el README. Mientras tanto, ¡prueba el modo Solo!
          </div>
        )}

        {tab === 'public' && onlineEnabled && (
          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              <ArcadeButton color="red" size="lg" className="flex-1" onClick={quick} disabled={loading}>
                <Zap size={16} /> Partida rápida
              </ArcadeButton>
              <ArcadeButton color="blue" size="lg" onClick={createPublic} disabled={loading}>Crear sala</ArcadeButton>
            </div>
            <div className="panel-inset p-2 max-h-48 overflow-y-auto scroll-thin">
              <div className="flex items-center justify-between mb-1">
                <span className="font-pixel text-[12px] text-white/50">SALAS ABIERTAS</span>
                <button onClick={refresh} className="text-white/50 hover:text-white"><RefreshCw size={14} /></button>
              </div>
              {rooms.length === 0 && <div className="text-[15px] text-white/50 py-2 text-center">No hay salas abiertas. ¡Crea una!</div>}
              {rooms.map((r) => (
                <div key={r.room_id} className="flex items-center gap-3 py-1.5 border-t border-white/5">
                  <span className="font-pixel text-[17px] text-[#f5c542] w-16">{r.code}</span>
                  <span className="flex-1 text-[15px] truncate">de {r.host_name ?? '—'}</span>
                  <span className="flex items-center gap-1 text-[15px] text-white/70"><Users size={14} />{r.players}/8</span>
                  <ArcadeButton color="green" size="sm" onClick={() => joinPublic(r.code)} disabled={loading}>Unirse</ArcadeButton>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'private' && onlineEnabled && (
          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              {(['join', 'create'] as const).map((m) => (
                <button key={m} onClick={() => setPrivMode(m)}
                  className={`flex-1 font-pixel text-[14px] py-2 rounded border-2 ${privMode === m ? 'border-[#f5c542] text-[#f5c542]' : 'border-ink-600 text-white/60'}`}>
                  {m === 'join' ? 'UNIRSE' : 'CREAR'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[14px] font-semibold text-white/80">
                  CÓDIGO DE SALA {privMode === 'create' && <span className="text-white/50 font-normal">(opcional)</span>}
                </span>
                <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                  placeholder={privMode === 'create' ? 'p. ej. AMIGOS' : 'p. ej. ABCD'}
                  className="bg-black/50 border-2 border-ink-600 rounded-md px-3 py-2 text-[19px] tracking-widest outline-none focus:border-[#f5c542] uppercase" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[14px] font-semibold text-white/80">
                  CONTRASEÑA {privMode === 'create' && <span className="text-[#f5c542] font-normal">(obligatoria, mín. 3)</span>}
                </span>
                <input value={password} type="text" autoComplete="off" onChange={(e) => setPassword(e.target.value)}
                  placeholder={privMode === 'create' ? 'Inventa una contraseña' : 'La que te han pasado'}
                  className={`bg-black/50 border-2 rounded-md px-3 py-2 text-[19px] outline-none focus:border-[#f5c542] ${privMode === 'create' && password.length < 3 ? 'border-[#f5c542]/60' : 'border-ink-600'}`} />
              </label>
            </div>
            <p className="text-[14px] text-white/60 -mt-1 leading-tight">
              {privMode === 'create'
                ? 'Pasa el código y la contraseña a tus amigos para que entren en "Privada → Unirse".'
                : 'Escribe el código y la contraseña que te ha pasado quien creó la sala.'}
            </p>
            <ArcadeButton color="purple" size="lg" onClick={privateGo} disabled={loading}>
              <Lock size={16} /> {privMode === 'create' ? 'Crear sala privada' : 'Entrar en la sala'}
            </ArcadeButton>
          </div>
        )}

        {tab === 'solo' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-4">
              <span className="font-pixel text-[16px] text-white/70">RIVALES IA</span>
              <input type="range" min={1} max={7} value={bots} onChange={(e) => { setBots(Number(e.target.value)); sfx.play('tick'); }} className="flex-1 accent-[#f5c542]" />
              <span className="font-pixel text-[28px] text-[#f5c542] chroma w-8 text-right">{bots}</span>
            </div>
            <div className="text-[14px] text-white/60 -mt-1">
              {bots + 1} jugadores · {Math.ceil((bots + 1) / 2)} baraja(s) · {Math.ceil((bots + 1) / 2) * 54} cartas
            </div>
            <TurnTimePicker value={soloTurn} onChange={setSoloTurn} />
            <FreneticToggle value={soloFrenetic} onChange={setSoloFrenetic} />
            <ArcadeButton color="orange" size="lg" onClick={() => { if (!needNick()) onSolo(bots, soloTurn, soloFrenetic); }}>
              <Bot size={16} /> Jugar ya
            </ArcadeButton>
          </div>
        )}
      </div>
      <HelpModal open={help} onClose={() => setHelp(false)} />
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
    </div>
  );
}
