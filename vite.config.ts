import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// El motor de reglas vive en supabase/functions/_shared/engine para que
// la Edge Function (Deno) y el frontend (Vite) usen EXACTAMENTE el mismo código.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@engine': fileURLToPath(new URL('./supabase/functions/_shared/engine/index.ts', import.meta.url)),
    },
  },
  server: { port: 5173 },
});
