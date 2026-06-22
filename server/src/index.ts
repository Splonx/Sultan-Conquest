import cors from "cors";
import express from "express";
import { randomUUID } from "crypto";
import { createServer } from "http";
import { Server, Socket } from "socket.io";

const PORT = Number(process.env.PORT ?? 4000);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:3000";

const ARENA = { width: 1400, height: 900 };
const PLAYER_RADIUS = 18;
const PLAYER_SPEED = 230;
const DASH_DISTANCE = 180;
const DASH_COOLDOWN = 3000;
const FIREBALL_COOLDOWN = 700;
const HEAL_COOLDOWN = 6000;
const SAND_COOLDOWN = 5000;
const RESPAWN_DELAY = 3000;
const WIN_SCORE = 10;
const TICK_RATE = 1000 / 30;

type Ability = "fireball" | "heal" | "dash" | "sand";

type Vec = {
  x: number;
  y: number;
};

type Obstacle = {
  id: string;
  kind: "rock" | "ruin" | "palm";
  x: number;
  y: number;
  radius: number;
};

type Player = {
  id: string;
  name: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  cursorX: number;
  cursorY: number;
  hp: number;
  alive: boolean;
  score: number;
  color: string;
  lastHitAt: number;
  deadAt: number | null;
  cooldowns: Record<Ability, number>;
};

type Projectile = {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  expiresAt: number;
};

type Burst = {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  radius: number;
  createdAt: number;
  expiresAt: number;
};

type Room = {
  code: string;
  players: Map<string, Player>;
  projectiles: Projectile[];
  bursts: Burst[];
  obstacles: Obstacle[];
  winnerId: string | null;
  roundMessage: string | null;
  nextRoundCheckAt: number;
};

const colors = [
  "#ef4444",
  "#22c55e",
  "#3b82f6",
  "#f59e0b",
  "#a855f7",
  "#14b8a6",
  "#f97316",
  "#ec4899"
];

const rooms = new Map<string, Room>();
const socketRooms = new Map<string, string>();

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.get("/health", (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ["GET", "POST"]
  }
});

io.on("connection", (socket) => {
  socket.on("createRoom", ({ playerName }: { playerName?: string }, ack) => {
    const code = makeRoomCode();
    const room = createRoom(code);
    rooms.set(code, room);
    joinRoom(socket, room, playerName);
    ack?.({ ok: true, code, playerId: socket.id });
    emitRoom(room);
  });

  socket.on("joinRoom", ({ code, playerName }: { code?: string; playerName?: string }, ack) => {
    const normalizedCode = sanitizeRoomCode(code);
    const room = normalizedCode ? rooms.get(normalizedCode) : null;

    if (!room) {
      ack?.({ ok: false, error: "Room introuvable." });
      return;
    }

    if (room.players.size >= 8) {
      ack?.({ ok: false, error: "Room pleine." });
      return;
    }

    joinRoom(socket, room, playerName);
    ack?.({ ok: true, code: room.code, playerId: socket.id });
    emitRoom(room);
  });

  socket.on("moveTo", (destination: Vec) => {
    const player = getSocketPlayer(socket.id);
    if (!player) return;

    player.targetX = clampNumber(destination?.x, PLAYER_RADIUS, ARENA.width - PLAYER_RADIUS);
    player.targetY = clampNumber(destination?.y, PLAYER_RADIUS, ARENA.height - PLAYER_RADIUS);
    player.cursorX = player.targetX;
    player.cursorY = player.targetY;
  });

  socket.on("aimAt", (position: Vec) => {
    const player = getSocketPlayer(socket.id);
    if (!player) return;

    player.cursorX = clampNumber(position?.x, 0, ARENA.width);
    player.cursorY = clampNumber(position?.y, 0, ARENA.height);
  });

  socket.on("useAbility", ({ ability, target }: { ability?: Ability; target?: Vec }) => {
    const found = getSocketRoomAndPlayer(socket.id);
    if (!found || !ability) return;
    useAbility(found.room, found.player, ability, target);
  });

  socket.on("leaveRoom", () => {
    leaveCurrentRoom(socket);
  });

  socket.on("disconnect", () => {
    leaveCurrentRoom(socket);
  });
});

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    tickRoom(room, TICK_RATE / 1000, now);
    emitRoom(room);
  }
}, TICK_RATE);

httpServer.listen(PORT, () => {
  console.log(`Sultan's Conquest server listening on :${PORT}`);
});

function createRoom(code: string): Room {
  return {
    code,
    players: new Map(),
    projectiles: [],
    bursts: [],
    obstacles: [
      { id: "rock-1", kind: "rock", x: 320, y: 210, radius: 45 },
      { id: "rock-2", kind: "rock", x: 1060, y: 660, radius: 52 },
      { id: "ruin-1", kind: "ruin", x: 690, y: 420, radius: 70 },
      { id: "ruin-2", kind: "ruin", x: 1110, y: 240, radius: 58 },
      { id: "palm-1", kind: "palm", x: 220, y: 700, radius: 42 },
      { id: "palm-2", kind: "palm", x: 900, y: 150, radius: 40 }
    ],
    winnerId: null,
    roundMessage: null,
    nextRoundCheckAt: 0
  };
}

function joinRoom(socket: Socket, room: Room, playerName?: string) {
  leaveCurrentRoom(socket);

  const spawn = findSpawn(room);
  const player: Player = {
    id: socket.id,
    name: cleanName(playerName),
    x: spawn.x,
    y: spawn.y,
    targetX: spawn.x,
    targetY: spawn.y,
    cursorX: spawn.x + 1,
    cursorY: spawn.y,
    hp: 100,
    alive: true,
    score: 0,
    color: colors[room.players.size % colors.length],
    lastHitAt: 0,
    deadAt: null,
    cooldowns: {
      fireball: 0,
      heal: 0,
      dash: 0,
      sand: 0
    }
  };

  room.players.set(socket.id, player);
  socketRooms.set(socket.id, room.code);
  socket.join(room.code);
}

function leaveCurrentRoom(socket: Socket) {
  const code = socketRooms.get(socket.id);
  if (!code) return;

  const room = rooms.get(code);
  if (room) {
    room.players.delete(socket.id);
    room.projectiles = room.projectiles.filter((projectile) => projectile.ownerId !== socket.id);
    room.bursts = room.bursts.filter((burst) => burst.ownerId !== socket.id);
    socket.leave(code);

    if (room.players.size === 0) {
      rooms.delete(code);
    } else {
      emitRoom(room);
    }
  }

  socketRooms.delete(socket.id);
}

function tickRoom(room: Room, dt: number, now: number) {
  for (const player of room.players.values()) {
    if (!player.alive) {
      if (player.deadAt && now - player.deadAt >= RESPAWN_DELAY && !room.winnerId) {
        const spawn = findSpawn(room);
        Object.assign(player, {
          x: spawn.x,
          y: spawn.y,
          targetX: spawn.x,
          targetY: spawn.y,
          cursorX: spawn.x + 1,
          cursorY: spawn.y,
          hp: 100,
          alive: true,
          deadAt: null
        });
      }
      continue;
    }

    movePlayer(room, player, dt);
  }

  for (const projectile of room.projectiles) {
    projectile.x += projectile.vx * dt;
    projectile.y += projectile.vy * dt;
  }

  resolveProjectiles(room, now);
  room.projectiles = room.projectiles.filter((projectile) => {
    const inBounds =
      projectile.x >= -50 &&
      projectile.x <= ARENA.width + 50 &&
      projectile.y >= -50 &&
      projectile.y <= ARENA.height + 50;
    return inBounds && projectile.expiresAt > now && !hitsObstacle(room, projectile.x, projectile.y, projectile.radius);
  });

  room.bursts = room.bursts.filter((burst) => burst.expiresAt > now);
  checkRound(room, now);
}

function movePlayer(room: Room, player: Player, dt: number) {
  const dx = player.targetX - player.x;
  const dy = player.targetY - player.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 2) return;

  const step = Math.min(distance, PLAYER_SPEED * dt);
  const nextX = player.x + (dx / distance) * step;
  const nextY = player.y + (dy / distance) * step;

  moveWithCollision(room, player, nextX, nextY);
}

function moveWithCollision(room: Room, player: Player, nextX: number, nextY: number) {
  const clampedX = clampNumber(nextX, PLAYER_RADIUS, ARENA.width - PLAYER_RADIUS);
  const clampedY = clampNumber(nextY, PLAYER_RADIUS, ARENA.height - PLAYER_RADIUS);

  if (!hitsObstacle(room, clampedX, clampedY, PLAYER_RADIUS)) {
    player.x = clampedX;
    player.y = clampedY;
    return;
  }

  const moveX = clampedX - player.x;
  const moveY = clampedY - player.y;
  const step = Math.hypot(moveX, moveY);
  if (step > 0) {
    const angle = Math.atan2(moveY, moveX);
    const candidates = [-0.75, 0.75, -1.25, 1.25, -Math.PI / 2, Math.PI / 2]
      .map((offset) => {
        const x = clampNumber(player.x + Math.cos(angle + offset) * step, PLAYER_RADIUS, ARENA.width - PLAYER_RADIUS);
        const y = clampNumber(player.y + Math.sin(angle + offset) * step, PLAYER_RADIUS, ARENA.height - PLAYER_RADIUS);
        return { x, y, distanceToTarget: Math.hypot(player.targetX - x, player.targetY - y) };
      })
      .filter((candidate) => !hitsObstacle(room, candidate.x, candidate.y, PLAYER_RADIUS))
      .sort((a, b) => a.distanceToTarget - b.distanceToTarget);

    const best = candidates[0];
    if (best) {
      player.x = best.x;
      player.y = best.y;
      return;
    }
  }

  if (!hitsObstacle(room, clampedX, player.y, PLAYER_RADIUS)) {
    player.x = clampedX;
  }
  if (!hitsObstacle(room, player.x, clampedY, PLAYER_RADIUS)) {
    player.y = clampedY;
  }
}

function resolveProjectiles(room: Room, now: number) {
  const surviving: Projectile[] = [];

  for (const projectile of room.projectiles) {
    let consumed = false;
    for (const player of room.players.values()) {
      if (!player.alive || player.id === projectile.ownerId) continue;

      const distance = Math.hypot(player.x - projectile.x, player.y - projectile.y);
      if (distance <= PLAYER_RADIUS + projectile.radius) {
        damagePlayer(room, player, projectile.ownerId, projectile.damage, now);
        consumed = true;
        break;
      }
    }

    if (!consumed) surviving.push(projectile);
  }

  room.projectiles = surviving;
}

function useAbility(room: Room, player: Player, ability: Ability, target?: Vec) {
  const now = Date.now();
  if (!player.alive || room.winnerId || player.cooldowns[ability] > now) return;

  const aim = normalizeAim(player, target);

  if (ability === "fireball") {
    const speed = 620;
    room.projectiles.push({
      id: randomUUID(),
      ownerId: player.id,
      x: player.x + aim.x * (PLAYER_RADIUS + 12),
      y: player.y + aim.y * (PLAYER_RADIUS + 12),
      vx: aim.x * speed,
      vy: aim.y * speed,
      radius: 10,
      damage: 20,
      expiresAt: now + 1400
    });
    player.cooldowns.fireball = now + FIREBALL_COOLDOWN;
  }

  if (ability === "heal") {
    player.hp = Math.min(100, player.hp + 25);
    player.cooldowns.heal = now + HEAL_COOLDOWN;
  }

  if (ability === "dash") {
    const nextX = player.x + aim.x * DASH_DISTANCE;
    const nextY = player.y + aim.y * DASH_DISTANCE;
    moveWithCollision(room, player, nextX, nextY);
    player.targetX = player.x;
    player.targetY = player.y;
    player.cooldowns.dash = now + DASH_COOLDOWN;
  }

  if (ability === "sand") {
    const radius = 95;
    room.bursts.push({
      id: randomUUID(),
      ownerId: player.id,
      x: player.x,
      y: player.y,
      radius,
      createdAt: now,
      expiresAt: now + 380
    });

    for (const targetPlayer of room.players.values()) {
      if (!targetPlayer.alive || targetPlayer.id === player.id) continue;
      const distance = Math.hypot(targetPlayer.x - player.x, targetPlayer.y - player.y);
      if (distance <= radius + PLAYER_RADIUS) {
        damagePlayer(room, targetPlayer, player.id, 15, now);
      }
    }

    player.cooldowns.sand = now + SAND_COOLDOWN;
  }
}

function damagePlayer(room: Room, victim: Player, attackerId: string, damage: number, now: number) {
  victim.hp = Math.max(0, victim.hp - damage);
  victim.lastHitAt = now;

  if (victim.hp > 0) return;

  victim.alive = false;
  victim.deadAt = now;
  victim.targetX = victim.x;
  victim.targetY = victim.y;

  const attacker = room.players.get(attackerId);
  if (attacker && attacker.id !== victim.id) {
    attacker.score += 1;
    if (attacker.score >= WIN_SCORE) {
      room.winnerId = attacker.id;
      room.roundMessage = `${attacker.name} gagne la partie !`;
    }
  }
}

function checkRound(room: Room, now: number) {
  if (room.winnerId || room.players.size < 2 || now < room.nextRoundCheckAt) return;

  const alivePlayers = Array.from(room.players.values()).filter((player) => player.alive);
  if (alivePlayers.length === 1) {
    room.roundMessage = `${alivePlayers[0].name} survit au round`;
    room.nextRoundCheckAt = now + RESPAWN_DELAY + 500;
  } else if (room.roundMessage && now > room.nextRoundCheckAt) {
    room.roundMessage = null;
  }
}

function emitRoom(room: Room) {
  io.to(room.code).emit("gameState", serializeRoom(room));
}

function serializeRoom(room: Room) {
  const now = Date.now();
  return {
    code: room.code,
    arena: ARENA,
    obstacles: room.obstacles,
    players: Array.from(room.players.values()).map((player) => ({
      id: player.id,
      name: player.name,
      x: Math.round(player.x),
      y: Math.round(player.y),
      hp: player.hp,
      alive: player.alive,
      score: player.score,
      color: player.color,
      hit: now - player.lastHitAt < 180,
      respawnIn: player.deadAt ? Math.max(0, RESPAWN_DELAY - (now - player.deadAt)) : 0,
      cooldowns: {
        fireball: Math.max(0, player.cooldowns.fireball - now),
        heal: Math.max(0, player.cooldowns.heal - now),
        dash: Math.max(0, player.cooldowns.dash - now),
        sand: Math.max(0, player.cooldowns.sand - now)
      }
    })),
    projectiles: room.projectiles.map((projectile) => ({
      id: projectile.id,
      ownerId: projectile.ownerId,
      x: Math.round(projectile.x),
      y: Math.round(projectile.y),
      radius: projectile.radius
    })),
    bursts: room.bursts.map((burst) => ({
      id: burst.id,
      ownerId: burst.ownerId,
      x: burst.x,
      y: burst.y,
      radius: burst.radius,
      progress: (now - burst.createdAt) / (burst.expiresAt - burst.createdAt)
    })),
    winnerId: room.winnerId,
    roundMessage: room.roundMessage,
    winScore: WIN_SCORE
  };
}

function getSocketRoomAndPlayer(socketId: string) {
  const code = socketRooms.get(socketId);
  const room = code ? rooms.get(code) : null;
  const player = room?.players.get(socketId);
  return room && player ? { room, player } : null;
}

function getSocketPlayer(socketId: string) {
  return getSocketRoomAndPlayer(socketId)?.player ?? null;
}

function normalizeAim(player: Player, target?: Vec) {
  const targetX = clampNumber(target?.x ?? player.cursorX, 0, ARENA.width);
  const targetY = clampNumber(target?.y ?? player.cursorY, 0, ARENA.height);
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const distance = Math.hypot(dx, dy) || 1;
  return { x: dx / distance, y: dy / distance };
}

function findSpawn(room: Room) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const point = {
      x: 90 + Math.random() * (ARENA.width - 180),
      y: 90 + Math.random() * (ARENA.height - 180)
    };

    if (!hitsObstacle(room, point.x, point.y, PLAYER_RADIUS + 8)) {
      return point;
    }
  }

  return { x: ARENA.width / 2, y: ARENA.height / 2 };
}

function hitsObstacle(room: Room, x: number, y: number, radius: number) {
  return room.obstacles.some((obstacle) => {
    const distance = Math.hypot(obstacle.x - x, obstacle.y - y);
    return distance < obstacle.radius + radius;
  });
}

function cleanName(name?: string) {
  const cleaned = (name ?? "").trim().slice(0, 16);
  return cleaned || `Sultan ${Math.floor(100 + Math.random() * 900)}`;
}

function sanitizeRoomCode(code?: string) {
  const cleaned = (code ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return cleaned.length === 5 ? cleaned : null;
}

function makeRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";

  do {
    code = Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  } while (rooms.has(code));

  return code;
}

function clampNumber(value: unknown, min: number, max: number) {
  const number = typeof value === "number" && Number.isFinite(value) ? value : min;
  return Math.max(min, Math.min(max, number));
}
