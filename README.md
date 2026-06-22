# Sultan's Conquest Online V1

Simple browser multiplayer arena game:

- create a room
- share the code
- friends join
- play immediately
- no account, no login, no database

## Stack

- Client: Next.js, TypeScript, HTML5 Canvas, Socket.IO client
- Server: Node.js, Express, Socket.IO
- Deploy: client on Vercel, server on Railway

## Local Dev

From the project root:

```bash
npm install
npm run dev
```

This starts:

- server: `http://localhost:4000`
- client: `http://localhost:3000`

Open two browser windows at `http://localhost:3000`, create a room in one window, then join with the room code in the other.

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

## Environment

Client:

```bash
NEXT_PUBLIC_SERVER_URL=http://localhost:4000
```

Server:

```bash
PORT=4000
CLIENT_ORIGIN=http://localhost:3000
```

Example files are included:

- `client/.env.local.example`
- `server/.env.example`

## Vercel Client Deploy

Recommended:

1. Create a new Vercel project using the `client` folder as the root directory.
2. Set the environment variable:

```bash
NEXT_PUBLIC_SERVER_URL=https://your-railway-server.up.railway.app
```

3. Framework preset: `Next.js`
4. Build command:

```bash
npm run build
```

5. Output directory: `.next`

If Vercel deploys from the repository root instead, the root `vercel.json` builds `client` and uses `client/.next` as the output directory.

If you see `No Output Directory named "public" found`, remove `public` from Vercel Project Settings or let the included `vercel.json` override it. This is a Next.js app, so the build output is `.next`, not `public`.

## Railway Server Deploy

1. Create a new Railway project using the `server` folder as the root directory.
2. Set environment variables:

```bash
PORT=4000
CLIENT_ORIGIN=https://your-vercel-client.vercel.app
```

3. Build command:

```bash
npm run build
```

4. Start command:

```bash
npm start
```

Railway may provide `PORT` automatically. If it does, keep using Railway's provided value.

## Manual Test Checklist

1. Run `npm install`
2. Run `npm run dev`
3. Open two browsers at `http://localhost:3000`
4. Create a room
5. Join with the room code
6. Move both players with mouse clicks
7. Shoot with `S`
8. Heal with `W`
9. Dash with `E`
10. Kill a player
11. Confirm score increases
12. Confirm victory at 10 kills
