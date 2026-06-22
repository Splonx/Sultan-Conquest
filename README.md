# Sultan's Conquest Online V1

Simple multiplayer browser arena game:

- create a room
- share the code
- friends join
- play immediately
- no account, no login, no database

## Project Structure

```text
client/  Next.js + TypeScript + HTML5 Canvas
server/  Node.js + Express + Socket.IO
```

The real frontend is `client`. It is a Next.js app, not Vite.

Minimum Next.js files:

- `client/app/page.tsx`
- `client/app/layout.tsx`
- `client/package.json`
- `client/next.config.js`
- `client/tsconfig.json`

## Local Setup

Start the realtime server:

```bash
cd server
npm install
npm run dev
```

In another terminal, start the Next.js client:

```bash
cd client
npm install
npm run dev
```

Local URLs:

- server: `http://localhost:4000`
- client: `http://localhost:3000`

Create `client/.env.local` for local play:

```bash
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000
```

Server environment:

```bash
PORT=4000
CLIENT_ORIGIN=http://localhost:3000
```

Example files:

- `client/.env.local.example`
- `server/.env.example`

## Controls

- Mouse click: move
- S: fireball, 20 damage, 0.7s cooldown
- W: heal, +25 HP, 6s cooldown
- E: dash toward mouse, 3s cooldown
- Q: sand burst area attack, 15 damage, 5s cooldown

## Gameplay

- Free For All desert arena
- 2 to 8 players
- 100 HP per player
- death at 0 HP
- respawn after 3 seconds
- +1 score per kill
- first player to 10 kills wins
- simple collision against rocks, ruins, palms, and arena borders

## Vercel Deploy

Use these Vercel Project Settings:

- Root Directory: `client`
- Framework Preset: `Next.js`
- Install Command: `npm install`
- Build Command: `npm run build`
- Output Directory: `.next`

Environment variable:

```bash
NEXT_PUBLIC_SOCKET_URL=https://your-railway-server.up.railway.app
```

Important: if Vercel says `No Next.js version detected`, the project root is wrong. Set Root Directory to `client`, because `next`, `react`, and `react-dom` are in `client/package.json`.

Important: if Vercel says `No Output Directory named "public" found`, remove `public` from Output Directory and use `.next`.

The root `vercel.json` is only a fallback for repository-root deployments. The recommended setup is still Root Directory `client`.

## Railway Deploy

Use these Railway settings:

- Root Directory: `server`
- Build Command: `npm run build`
- Start Command: `npm start`

Environment variables:

```bash
CLIENT_ORIGIN=https://your-vercel-client.vercel.app
```

Railway usually provides `PORT` automatically. If not, set:

```bash
PORT=4000
```

## Manual Test Checklist

1. Start the server with `cd server && npm install && npm run dev`
2. Start the client with `cd client && npm install && npm run dev`
3. Open two browsers at `http://localhost:3000`
4. Create a room
5. Join with the room code
6. Move both players with mouse clicks
7. Shoot with `S`
8. Heal with `W`
9. Dash with `E`
10. Use sand burst with `Q`
11. Kill a player
12. Confirm score increases
13. Confirm victory at 10 kills
