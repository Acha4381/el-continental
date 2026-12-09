# 🃏 El Continental — multijugador en tiempo real, estética retro arcade

Juego de cartas español **El Continental** (7 rondas, 2–8 jugadores, mecánica **¡PUEDO!**) con fondo shader hipnótico, capa CRT, cartas con inclinación 3D, Jokers holográficos y sonido chiptune sintetizado. Las caras de las cartas, el Joker (4 variantes), los 14 reversos y el logo están en `public/` y salen de los diseños de referencia del proyecto. El sonido (efectos y música lounge) se genera con Web Audio API, sin ficheros de audio.

- **Solo vs IA**: funciona al instante y sin configurar nada (de 1 a 7 bots).
- **Online**: salas públicas (con partida rápida), salas privadas con código y contraseña, y lobby en tiempo real. Necesita un proyecto **gratuito** de Supabase.

---

## 🌐 Opción sin instalar nada (todo desde el navegador)

1. **Supabase** (supabase.com → New project, plan Free):
   - **SQL Editor** → pega `supabase/schema.sql` → **Run**.
   - **Authentication → Sign In / Providers** → activa **Allow anonymous sign-ins**.
   - **Edge Functions → Deploy a new function → Via Editor** → nombre **`game-action`** → borra el ejemplo, pega **todo** `supabase/dashboard/game-action.ts` → **Deploy**. Después, en los ajustes de la función, desactiva **Enforce JWT verification** (la función ya comprueba el usuario por dentro).
   - **Project Settings → API** (o **Connect**): copia la **Project URL** y la **anon / publishable key**.
2. **GitHub** (github.com → New repository, p. ej. `el-continental`) → **uploading an existing file** → arrastra el contenido de la carpeta del proyecto. GitHub admite 100 archivos por subida: sube primero todo **menos** la carpeta `public/cards`, pulsa **Commit**, y luego sube `public/cards` (arrástrala dentro de la carpeta `public`).
3. **Vercel** (vercel.com → entra con GitHub → **Add New → Project** → importa el repositorio). Antes de **Deploy**, en **Environment Variables** añade `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Vercel compila el juego en sus servidores y te da un enlace `https://….vercel.app`.
4. Comparte el enlace: uno crea una **sala privada** (código + contraseña) y los demás se unen.

> `supabase/dashboard/game-action.ts` es la misma función de `supabase/functions/game-action` con el motor incluido en un solo archivo, para poder pegarla en el editor web.

---

## 🚀 Guía rápida en 4 pasos (con terminal, todo en capa gratuita)

### 1 · Crea el proyecto en Supabase
1. En <https://supabase.com> → **New project** (plan Free).
2. **SQL Editor** → **New query** → pega **todo** `supabase/schema.sql` → **Run**. Crea las tablas, las políticas RLS, las RPC y la publicación Realtime. Puedes volver a ejecutarlo sin problema.
3. **Authentication → Sign In / Providers** → activa **Allow anonymous sign-ins** (los jugadores entran solo con su nickname).

### 2 · Despliega el árbitro (Edge Function)
```bash
npm install
npx supabase login
npx supabase link --project-ref TU_PROJECT_REF   # sale en la URL del dashboard
npm run deploy:fn                                # = supabase functions deploy game-action --no-verify-jwt
```
No hace falta configurar secretos: `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya existen dentro de las Edge Functions.

### 3 · Ejecuta en local
```bash
cp .env.example .env.local
# Rellena VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (Project Settings → API; vale la anon key o la publishable key)
npm run dev        # http://localhost:5173
```

### 4 · Publica en Vercel
1. Sube el proyecto a GitHub → en <https://vercel.com> **Add New → Project** → impórtalo (Vercel detecta Vite automáticamente).
2. En **Environment Variables** añade `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
3. **Deploy**. `vercel.json` ya incluye el rewrite para SPA.

> Sin las variables de entorno la web funciona igual en modo **Solo vs IA**, y las opciones online te muestran un aviso.

---

## 🏗️ Arquitectura

```
navegador (React)                         Supabase (Free)
──────────────────                        ─────────────────────────────────────────
MainMenu / Lobby ── RPC ───────────────▶  create_room · join_room · quick_match ·
                                          leave_room · list_public_rooms (security definer)
GameScreen ─── functions.invoke ───────▶  Edge Function "game-action"
                                            └─ motor TS compartido (applyAction)
                                            └─ commit_game() → CAS por versión
            ◀── Realtime postgres_changes ── game_views (RLS: cada uno solo SU fila)
            ◀── Realtime Presence ─────────  quién está conectado
```

- **Autoritativo y sin trampas:** el estado completo (mazo y manos) vive en `game_states`. Esa tabla tiene RLS activado **sin políticas**, así que solo la lee el `service_role` desde la Edge Function. Cada jugador recibe su `game_views` personalizada: ve su mano y del resto solo la información pública.
- **Un único motor de reglas:** `supabase/functions/_shared/engine/` es TypeScript puro sin dependencias. Lo usan **tanto** la Edge Function (Deno) **como** el frontend (Vite, alias `@engine`) en modo Solo. Las reglas no se pueden desincronizar.
- **Concurrencia:** `commit_game` solo guarda si la versión no ha cambiado (compare-and-swap). Si dos jugadores pulsan ¡PUEDO! a la vez, la función reintenta y gana el orden de prioridad de las reglas.
- **Temporizadores:** la ventana de 4 s y el tiempo de turno se guardan como *deadlines* del servidor. Cualquier cliente envía un `tick` al vencer, el servidor lo valida con su propio reloj y la acción es idempotente.
- **Robustez:** se reconecta al recargar la página, hay sondeo de respaldo si se cae el websocket, auto-juego si un jugador agota su tiempo de turno y limpieza automática de salas abandonadas.

### Estructura
```
├─ index.html · package.json · vite.config.ts · tailwind.config.js · vercel.json
├─ supabase/
│  ├─ schema.sql                      ← pegar en el SQL Editor
│  ├─ config.toml
│  └─ functions/
│     ├─ _shared/engine/              ← MOTOR (compartido cliente/servidor)
│     │  ├─ types.ts  cards.ts  rules.ts  melds.ts  game.ts  ai.ts  index.ts
│     └─ game-action/index.ts         ← árbitro online
├─ src/
│  ├─ App.tsx · main.tsx · index.css
│  ├─ lib/       supabase.ts · audio.ts (Web Audio)
│  ├─ hooks/     useGameController.ts (Solo e Online con la misma interfaz)
│  ├─ components/ PlayingCard · Hand (abanico + drag&drop) · Table · PuedoBar · HUD · Modals ·
│  │              ArcadeButton · ShaderBackground (WebGL + CRT)
│  └─ screens/   MainMenu · Lobby · GameScreen
└─ tests/engine.test.ts               ← npm test
```

---

## 🎮 Cómo se juega en la interfaz

| Acción | Cómo |
|---|---|
| Robar | Clic en el **mazo** o en el **pozo** (si la carta del pozo está viva) |
| Seleccionar / reordenar | Clic en la carta / arrástrala dentro del abanico |
| Bajar jugada | Pulsa **Bajar jugada**: en la zona *Combinaciones en mesa* aparecen los huecos que pide la ronda (Trío 1, Trío 2, Escalera 1…). Selecciona las cartas de cada uno y pulsa **Confirmar**, o toca el hueco. Si tocas un hueco ya lleno, sus cartas vuelven a la mano. **Ayuda** los rellena automáticamente. Con todos llenos, pulsa **¡Bajar jugada!** |
| Meter cartas | Selecciona las cartas y haz clic en la combinación de la mesa (se ilumina si encajan), o pulsa **Apoyar / Cambiar Joker** para que se coloquen solas |
| ¡PUEDO! | Botón dorado con barra de 7 s y cuadrado rojo **PASAR** a su derecha. Si te toca a ti, toca el pozo para coger la carta |
| Guía | Botón **?** |
| Ajustes | Botón **Ajustes** (menú y barra lateral): cada jugador elige el **reverso** de las cartas que ve (14 diseños), activa o desactiva los **efectos** y la **música** y regula el volumen. Se guarda en su navegador |
| Tiempo por turno | El anfitrión lo elige en la sala de espera (30, 60, 90, 120 o 180 s, o sin límite). En Solo se elige en el menú. Si se agota, el juego roba y descarta automáticamente por ese jugador |

Añade `?seed=123` a la URL para repetir siempre el mismo reparto en modo Solo.

---

## 📜 Reglas implementadas (y cómo se han interpretado los casos dudosos)

- **Barajas:** 1 de 54 cartas (52 + 2 Jokers) por cada 2 jugadores, redondeando hacia arriba.
- **Jugadas de cada ronda:** R1 2T (7 cartas) · R2 1T+1E (8) · R3 2E (9) · R4 3T (10) · R5 2T+1E (11) · R6 1T+2E (12) · R7 3E (13).
- **Tríos:** 3 o más cartas del mismo valor, con como máximo 1 Joker por cada 2 naturales. **Escaleras:** 4 o más cartas consecutivas del mismo palo, con el As bajo o alto pero sin dar la vuelta, y nunca 2 Jokers seguidos. Solo los Jokers son comodines.
- **Bajada:** exactamente las combinaciones de la jugada de la ronda, aunque cada una puede tener más cartas del mínimo. Después se puede apoyar en cualquier combinación de la mesa y cambiar el Joker de una escalera por la carta natural exacta. Solo se apoya tras haber bajado.
- **Ronda 7:** el jugador roba siempre primero. No existe el cierre por descarte. Solo se puede bajar cuando **todas** las cartas de la mano están ligadas en las 3 escaleras, y se bajan todas a la vez sin que sobre ninguna (bonificación de −70).
- **Orden de juego:** en sentido contrario a las agujas del reloj (el siguiente se sienta a tu derecha).
- **¡PUEDO!:** tras cada descarte, los demás (menos quien descarta y quien tiene el turno) tienen **7 s** para pedir la carta.
  - El que la pide se la lleva + 1 carta de castigo y el turno sigue con quien tocaba, que roba del mazo. Si varios la piden, gana el más cercano en el orden de juego.
  - Al jugador del turno la carta **no se le caduca**: puede cogerla del pozo como robo normal (sin castigo) en cuanto quiera, incluso antes de que acaben los 7 s.
  - Con 2 jugadores no hay ventana: el descarte pasa directamente al otro.
- **Jugadores que se van (online):** si alguien deja de estar conectado más de 25 s, una IA juega por él hasta que vuelva (se ve la etiqueta **IA**).
- **Inicio de ronda:** se destapa una carta en el pozo que el primer jugador puede coger.
- **Puntuación:** del 2 al 9 valen su número; 10, J, Q y K valen 10; el As 20; el Joker 50. Cerrar descartando suma 0 y cerrar sin descartar resta de −10 a −70 según la ronda. Gana quien tenga menos puntos tras la ronda 7.
- **Mazo agotado:** el montón de cartas descartadas (salvo la cima) se baraja como mazo nuevo un **máximo de 2 veces** por ronda. Si vuelve a agotarse, la ronda termina sin cierre y todos suman sus cartas.
- **Joker en escalera:** si sobra un Joker al bajar, se coloca en el extremo alto (o en el bajo si arriba no cabe).

---

## 🧪 Tests
```bash
npm test
```
Valida tríos, escaleras, apoyos, robo de Joker y el buscador de jugadas. Además simula **42 partidas completas** bot contra bot (de 2 a 8 jugadores) comprobando que no se pierde ni se duplica ninguna carta, y prueba la prioridad y el castigo de ¡PUEDO!.

## 🆓 Límites de la capa gratuita
Una partida de 8 jugadores mueve unos pocos KB por acción. El plan Free de Supabase (500 K invocaciones de Edge Functions al mes, 200 conexiones Realtime simultáneas y 500 MB de base de datos) da para muchísimas partidas. Los proyectos Free se pausan tras 1 semana sin uso; se reactivan con un clic.
