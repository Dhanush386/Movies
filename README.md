# CineSync — Watch Together, Anywhere.

CineSync is a full-stack, mobile-responsive peer-to-peer watch party platform. A host on a laptop selects a locally stored movie file and streams both video and audio directly to a guest's mobile phone (Android Chrome or iPhone Safari) over WebRTC — with zero cloud uploads, synchronized playback, two-way voice calling, and real-time chat.

---

## Architecture

```
React + Vite Frontend (Laptop & Mobile Browser)
        │
        ├── Socket.IO (WSS/HTTP) ──► Node.js + Express + Socket.IO Server
        │                              ├── Cryptographic 6-char room management (max 2)
        │                              ├── WebRTC & Voice SDP/ICE signaling relay
        │                              ├── Server-authoritative playback sync
        │                              └── Validated, rate-limited live chat
        │
        └── WebRTC Peer Connections (STUN + TURN Relay Fallback)
               ├── Movie PeerConnection: Host HTML5 <video>.captureStream() -> Guest <video>
               └── Voice PeerConnection: Two-way getUserMedia({ audio }) <-> <audio>
```

### Important Architectural Notes
- **No Movie Uploads**: Movie files remain on the host's device (`URL.createObjectURL()`). The host's laptop must stay online while streaming.
- **In-Memory Rooms (v1)**: Active rooms are stored in server memory (`RoomManager`). Restarting the backend clears active rooms.
- **Stream Quality / Adaptive Bitrate**: Because the host streams directly from a browser-captured `<video>.captureStream()` source without a server-side SFU/transcoder, WebRTC uses the browser's built-in congestion control (GCC) rather than multi-rendition HLS/DASH adaptive bitrate ladders. For the smoothest cross-state mobile streaming, use MP4 (H.264/AAC) or WebM (VP8/VP9/Opus) at 720p–1080p.
- **TURN Credentials Stay Server-Side**: `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`, and `TURN_STATIC_AUTH_SECRET` are never placed in frontend `VITE_*` variables. The backend delivers ICE server configuration only to authenticated room participants inside `room:created` / `room:joined`.

---

## Project Structure

```
CineSync/
├── client/                  # React + Vite + Tailwind CSS frontend
│   ├── src/
│   │   ├── components/      # VideoPlayer, MovieSelector, ChatPanel, VoiceCallPanel, ParticipantsPanel
│   │   ├── context/         # WatchPartyContext (Socket.IO lifecycle & session recovery)
│   │   ├── hooks/           # useLocalMovie, useWebRtcStream, usePlaybackSync, useVoiceCall
│   │   ├── pages/           # LandingPage, CreateRoomPage, JoinRoomPage, WatchRoomPage
│   │   ├── services/        # Socket.IO client & REST helpers
│   │   └── utils/           # Formatters & browser capability detection
├── server/                  # Node.js + Express + Socket.IO backend (ES Modules)
│   ├── src/
│   │   ├── config/          # Environment & STUN/TURN ICE server configuration
│   │   ├── controllers/     # Health & public room status endpoints
│   │   ├── middleware/      # HTTP & Socket.IO rate limiters
│   │   ├── services/        # RoomManager (rooms, tokens, playback state, cleanup)
│   │   ├── sockets/         # Room, WebRTC, Playback, Chat, and Voice handlers
│   │   └── utils/           # Cryptographic room codes & input validation
├── shared/events.js         # Shared Socket.IO event constants & constraints
├── e2e/                     # Playwright desktop+mobile browser E2E suite
└── .env.example
```

---

## Local Setup & Installation

### Prerequisites
- **Node.js 20 LTS** (or >= 18.18) and **npm**
- Modern browsers: Chrome/Edge on laptop (Host) and Chrome on Android or Safari on iPhone (Guest)

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Variables
Copy `.env.example` to `server/.env` and `client/.env` (or configure your hosting provider):

`server/.env`:
```env
PORT=3001
CLIENT_URL=http://localhost:5173
NODE_ENV=development
STUN_URL=stun:stun.l.google.com:19302
STUN_URL_SECONDARY=stun:stun1.l.google.com:19302
TURN_URL=
TURN_USERNAME=
TURN_CREDENTIAL=
```

`client/.env`:
```env
VITE_SERVER_URL=http://localhost:3001
```

### 3. Run Locally (Development)
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`

---

## Configuring TURN for Cross-State / Cellular Streaming

Direct peer-to-peer WebRTC frequently fails when one participant is on cellular data (CGNAT) or behind a symmetric NAT router. **A TURN server is required for reliable cross-network streaming.**

### Option A: Managed TURN Provider (Fastest)
Use a provider such as **Metered.ca**, **Cloudflare Calls TURN**, or **Twilio Network Traversal**, and set in `server/.env`:
```env
TURN_URL=turn:global.relay.metered.ca:80,turn:global.relay.metered.ca:443?transport=tcp,turns:global.relay.metered.ca:443?transport=tcp
TURN_USERNAME=your-turn-username
TURN_CREDENTIAL=your-turn-credential
```

### Option B: Self-Hosted `coturn` with Ephemeral Credentials (Recommended for Production)
Configure `/etc/turnserver.conf` with `use-auth-secret` and `static-auth-secret=YOUR_SECRET`, open UDP/TCP 3478, TLS 5349, and media relay ports, then set in `server/.env`:
```env
TURN_URL=turn:turn.yourdomain.com:3478,turns:turn.yourdomain.com:5349?transport=tcp
TURN_STATIC_AUTH_SECRET=YOUR_SECRET
TURN_CREDENTIAL_TTL_SECONDS=43200
```
CineSync will automatically generate time-limited HMAC-SHA1 TURN credentials per room participant.

---

## Running Automated Tests & Build

```bash
# Run backend unit + Socket.IO integration tests (Vitest + Supertest)
npm run test:server

# Run frontend component tests (Vitest + React Testing Library)
npm run test:client

# Build production frontend bundle
npm run build

# Run Playwright browser E2E tests (after installing Playwright browsers: npx playwright install chromium)
npm run test:e2e
```

---

## Public Deployment on Vercel (Frontend + Backend API Together)

CineSync deploys **both the React/Vite frontend (`client/`) and the Node.js `/api/*` backend (`api/index.js`) inside one single Vercel project**, backed by **Supabase** (Postgres room state + Realtime WebSocket broadcast for WebRTC signaling, playback sync, voice call state, and live chat).

### 1. Set Up Supabase (Free Tier)
1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run the contents of [supabase/schema.sql](supabase/schema.sql) to create `cinesync_rooms`, `cinesync_participants`, and `cinesync_messages` with Row Level Security enabled.
3. From **Project Settings -> API**, copy:
   - `Project URL`
   - `anon` public key
   - `service_role` secret key

### 2. Deploy Everything to Vercel
1. Push this repository to GitHub and import it into Vercel.
2. Keep **Root Directory** as `.` (repository root). [vercel.json](vercel.json) automatically:
   - Installs root + client packages
   - Builds `client/dist`
   - Routes `/api/*` to the single serverless entrypoint [api/index.js](api/index.js)
   - Routes SPA URLs (`/create`, `/join/:code`, `/room/:code`) to `/index.html`
3. In Vercel **Project Settings -> Environment Variables**, add:
   - `VITE_SUPABASE_URL` = your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase `anon` key
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase `service_role` key *(server-only, never `VITE_`)*
   - `TURN_URL` = your managed TURN / `coturn` URLs *(server-only)*
   - `TURN_USERNAME` & `TURN_CREDENTIAL` (or `TURN_STATIC_AUTH_SECRET`) *(server-only)*
4. Deploy (or redeploy after saving environment variables so `VITE_*` variables are baked into the client bundle).

> **Note**: `VITE_SERVER_URL` can be left **unset** on Vercel because the frontend calls `/api/*` on the same Vercel origin. (If you ever run the standalone Socket.IO server in `server/src/server.js` separately, e.g. via [render.yaml](render.yaml), set `VITE_SERVER_URL` and omit `VITE_SUPABASE_*`.)

---

## Physical Device Verification Checklist (Cross-Network)

Automated unit/E2E tests validate signaling, room rules, UI flows, and layout on localhost, **but cannot prove cross-ISP NAT traversal or mobile hardware decoding**. Verify on two physical devices on separate networks (Laptop on home Wi-Fi, Phone on 4G/5G cellular):

1. Host creates room on Windows Chrome and shares 6-char code or `/join/CODE` link.
2. Guest opens link on Android Chrome or iPhone Safari (no app install).
3. Host selects a local `.mp4` (H.264/AAC) or `.webm` file.
4. Guest taps **Start Watching** and confirms both video and movie audio play.
5. Test Play, Pause, and Seek from both Laptop and Phone.
6. Test Live Chat and Two-Way Voice Call (confirm echo cancellation and mute).
7. Test Portrait and Landscape Fullscreen on mobile.
8. Temporarily toggle Airplane Mode / switch Wi-Fi -> Cellular on phone and verify reconnection recovery.
