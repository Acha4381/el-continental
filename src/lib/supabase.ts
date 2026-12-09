import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Action, GameView } from '@engine';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null =
  url && key && !url.includes('TU-PROYECTO')
    ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true }, realtime: { params: { eventsPerSecond: 20 } } })
    : null;

export const onlineEnabled = !!supabase;

/** Sesión anónima (Supabase Auth → Anonymous sign-ins debe estar activado). */
export async function ensureSession(): Promise<string> {
  if (!supabase) throw new Error('Modo online no configurado');
  const { data } = await supabase.auth.getSession();
  if (data.session?.user) return data.session.user.id;
  const { data: d, error } = await supabase.auth.signInAnonymously();
  if (error || !d.user) {
    throw new Error(
      error?.message?.toLowerCase().includes('anonymous')
        ? 'Activa "Anonymous sign-ins" en Supabase → Authentication → Sign In / Providers'
        : (error?.message ?? 'No se pudo iniciar sesión'),
    );
  }
  return d.user.id;
}

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new Error('Modo online no configurado');
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export interface ActionResponse {
  ok: boolean;
  error?: string;
  noop?: boolean;
  view?: GameView;
}

export async function gameAction(roomId: string, action: Action | { type: 'start' }): Promise<ActionResponse> {
  if (!supabase) return { ok: false, error: 'Modo online no configurado' };
  const { data, error } = await supabase.functions.invoke('game-action', { body: { roomId, action } });
  if (error) {
    // FunctionsHttpError trae la respuesta en error.context
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = await ctx.json();
        return { ok: false, error: body?.error ?? error.message };
      } catch { /* ignore */ }
    }
    return { ok: false, error: error.message };
  }
  return data as ActionResponse;
}

export interface RoomRow {
  id: string;
  code: string;
  is_public: boolean;
  host_id: string;
  status: 'lobby' | 'playing' | 'finished';
  turn_seconds: number;
  frenetic?: boolean;
}
export interface PlayerRow {
  room_id: string;
  user_id: string;
  nickname: string;
  seat: number;
}
export interface PublicRoom {
  room_id: string;
  code: string;
  host_name: string | null;
  players: number;
  created_at: string;
}
