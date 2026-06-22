"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

type AbilityKey = "fireball" | "heal" | "dash" | "sand";

type Player = {
  id: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  score: number;
  color: string;
  hit: boolean;
  respawnIn: number;
  cooldowns: Record<AbilityKey, number>;
};

type Obstacle = {
  id: string;
  kind: "rock" | "ruin" | "palm";
  x: number;
  y: number;
  radius: number;
};

type Projectile = {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  radius: number;
};

type Burst = {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  radius: number;
  progress: number;
};

type GameState = {
  code: string;
  arena: { width: number; height: number };
  obstacles: Obstacle[];
  players: Player[];
  projectiles: Projectile[];
  bursts: Burst[];
  winnerId: string | null;
  roundMessage: string | null;
  winScore: number;
};

type Screen = "home" | "lobby" | "game";

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL;
const missingSocketUrl = !SOCKET_URL;

const abilityMeta: Array<{ key: AbilityKey; hotkey: string; label: string }> = [
  { key: "sand", hotkey: "Q", label: "Sand Burst" },
  { key: "heal", hotkey: "W", label: "Heal" },
  { key: "dash", hotkey: "E", label: "Dash" },
  { key: "fireball", hotkey: "S", label: "Fireball" }
];

export function GameClient() {
  const [screen, setScreen] = useState<Screen>("home");
  const [name, setName] = useState("");
  const [roomInput, setRoomInput] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [state, setState] = useState<GameState | null>(null);
  const [error, setError] = useState(missingSocketUrl ? "NEXT_PUBLIC_SOCKET_URL is missing." : "");
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mouseWorldRef = useRef({ x: 700, y: 450 });
  const lastAimSentRef = useRef(0);

  const me = useMemo(() => state?.players.find((player) => player.id === playerId) ?? null, [playerId, state]);
  const sortedPlayers = useMemo(
    () => [...(state?.players ?? [])].sort((a, b) => b.score - a.score || b.hp - a.hp),
    [state]
  );
  const winner = state?.winnerId ? state.players.find((player) => player.id === state.winnerId) : null;

  useEffect(() => {
    if (!SOCKET_URL) {
      return;
    }

    const socket = io(SOCKET_URL, { transports: ["websocket", "polling"] });
    socketRef.current = socket;

    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("gameState", (nextState: GameState) => setState(nextState));

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (screen !== "game") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const socket = socketRef.current;
      if (!socket) return;

      if (key === "s") socket.emit("useAbility", { ability: "fireball", target: mouseWorldRef.current });
      if (key === "w") socket.emit("useAbility", { ability: "heal", target: mouseWorldRef.current });
      if (key === "e") socket.emit("useAbility", { ability: "dash", target: mouseWorldRef.current });
      if (key === "q") socket.emit("useAbility", { ability: "sand", target: mouseWorldRef.current });
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [screen]);

  useEffect(() => {
    if (screen !== "game" || !state) return;

    let frame = 0;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const draw = () => {
      renderGame(canvas, context, state, playerId);
      frame = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(frame);
  }, [playerId, screen, state]);

  const createRoom = () => {
    setError("");
    socketRef.current?.emit("createRoom", { playerName: name }, (response: { ok: boolean; code: string; playerId: string }) => {
      if (!response?.ok) {
        setError("Impossible de créer la room.");
        return;
      }
      setPlayerId(response.playerId);
      setRoomInput(response.code);
      setScreen("lobby");
    });
  };

  const joinRoom = () => {
    setError("");
    const code = roomInput.trim().toUpperCase();
    socketRef.current?.emit(
      "joinRoom",
      { code, playerName: name },
      (response: { ok: boolean; code?: string; playerId?: string; error?: string }) => {
        if (!response?.ok || !response.playerId || !response.code) {
          setError(response?.error ?? "Impossible de rejoindre la room.");
          return;
        }
        setPlayerId(response.playerId);
        setRoomInput(response.code);
        setScreen("lobby");
      }
    );
  };

  const leaveRoom = () => {
    socketRef.current?.emit("leaveRoom");
    setState(null);
    setPlayerId("");
    setScreen("home");
  };

  const handleCanvasPointer = (event: React.PointerEvent<HTMLCanvasElement>, sendAim: boolean) => {
    if (!state) return;
    const point = screenToWorld(event.currentTarget, event.clientX, event.clientY, state.arena);
    mouseWorldRef.current = point;

    if (sendAim && Date.now() - lastAimSentRef.current > 70) {
      socketRef.current?.emit("aimAt", point);
      lastAimSentRef.current = Date.now();
    }
  };

  const moveToPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!state) return;
    const point = screenToWorld(event.currentTarget, event.clientX, event.clientY, state.arena);
    mouseWorldRef.current = point;
    socketRef.current?.emit("moveTo", point);
  };

  if (screen === "home") {
    return (
      <main className="shell">
        <section className="home">
          <div className="brand">
            <h1>Sultan&apos;s Conquest Online</h1>
            <p>Crée une room, partage le code, entre dans l&apos;arène et lance des boules de feu avant que le sable ne retombe.</p>
          </div>

          <div className="panel">
            <h2>Play with friends</h2>
            <p>2 à 8 joueurs, sans compte. Le premier à 10 kills gagne.</p>

            <label className="field">
              <span>Player Name</span>
              <input maxLength={16} value={name} onChange={(event) => setName(event.target.value)} placeholder="Sultan Rouge" />
            </label>

            <label className="field">
              <span>Join Room</span>
              <input
                maxLength={5}
                value={roomInput}
                onChange={(event) => setRoomInput(event.target.value.toUpperCase())}
                placeholder="ABCDE"
              />
            </label>

            <div className="actions">
              <button className="primary" disabled={!connected || missingSocketUrl} onClick={createRoom}>
                Create Room
              </button>
              <button className="secondary" disabled={!connected || missingSocketUrl || roomInput.trim().length < 5} onClick={joinRoom}>
                Join Room
              </button>
            </div>
            <div className="error">{connected ? error : "Connexion au serveur..."}</div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="game-layout">
      <canvas
        ref={canvasRef}
        className="game-canvas"
        onPointerMove={(event) => handleCanvasPointer(event, true)}
        onPointerDown={moveToPointer}
      />

      {screen === "game" && state && (
        <div className="hud">
          <section className="hud-card">
            <div className="room-code">
              <span>Room</span>
              <strong>{state.code}</strong>
            </div>
            <div className="hpbar">
              <div style={{ width: `${me?.hp ?? 0}%` }} />
            </div>
            <div className="stats-row">
              <span>{me?.name ?? "Player"}</span>
              <strong>{me?.score ?? 0}/{state.winScore}</strong>
            </div>
          </section>

          <section className="hud-card abilities">
            {abilityMeta.map((ability) => {
              const cooldown = me ? me.cooldowns[ability.key] : 0;
              return (
                <div className="ability" key={ability.key}>
                  <strong>{ability.hotkey}</strong>
                  <span>{cooldown > 0 ? `${(cooldown / 1000).toFixed(1)}s` : ability.label}</span>
                </div>
              );
            })}
          </section>

          <section className="hud-card scoreboard">
            <h3>Classement</h3>
            {sortedPlayers.map((player) => (
              <div className="score-row" key={player.id}>
                <span className="dot" style={{ background: player.color }} />
                <span>{player.name}</span>
                <strong>{player.score}</strong>
              </div>
            ))}
          </section>
        </div>
      )}

      {screen === "lobby" && state && (
        <div className="overlay">
          <section className="lobby">
            <h2>Lobby</h2>
            <p>Partage ce code avec tes amis.</p>
            <div className="lobby-code">{state.code}</div>
            <div className="player-list">
              {state.players.map((player) => (
                <div className="player-pill" key={player.id}>
                  <span>{player.name}</span>
                  <strong>{player.score}</strong>
                </div>
              ))}
            </div>
            <div className="actions">
              <button className="primary" onClick={() => setScreen("game")}>
                Enter Arena
              </button>
              <button className="secondary" onClick={leaveRoom}>
                Leave
              </button>
            </div>
          </section>
        </div>
      )}

      {screen === "game" && (winner || state?.roundMessage) && (
        <div className="overlay">
          <section className="message">
            <h2>{winner ? `${winner.name} wins` : state?.roundMessage}</h2>
            <p>{winner ? "La partie est terminée. Crée une nouvelle room pour rejouer." : "Respawn imminent."}</p>
            {winner && (
              <button className="primary" onClick={leaveRoom}>
                Back Home
              </button>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function renderGame(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, state: GameState, playerId: string) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.floor(rect.width * dpr);
  const height = Math.floor(rect.height * dpr);

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  context.save();
  context.scale(dpr, dpr);
  context.clearRect(0, 0, rect.width, rect.height);

  const view = getView(rect.width, rect.height, state.arena);
  context.translate(view.offsetX, view.offsetY);
  context.scale(view.scale, view.scale);

  drawArena(context, state);
  drawBursts(context, state.bursts);
  drawProjectiles(context, state.projectiles);
  drawPlayers(context, state.players, playerId);

  context.restore();
}

function drawArena(context: CanvasRenderingContext2D, state: GameState) {
  const { width, height } = state.arena;

  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#f3c779");
  gradient.addColorStop(0.45, "#d89245");
  gradient.addColorStop(1, "#b76b32");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.strokeStyle = "rgba(118, 69, 35, 0.22)";
  context.lineWidth = 4;
  for (let y = 70; y < height; y += 96) {
    context.beginPath();
    for (let x = 0; x <= width; x += 40) {
      const wave = Math.sin((x + y) / 95) * 10;
      if (x === 0) context.moveTo(x, y + wave);
      else context.lineTo(x, y + wave);
    }
    context.stroke();
  }

  context.strokeStyle = "rgba(67, 38, 18, 0.62)";
  context.lineWidth = 18;
  context.strokeRect(9, 9, width - 18, height - 18);
  context.strokeStyle = "rgba(255, 237, 196, 0.42)";
  context.lineWidth = 3;
  context.strokeRect(22, 22, width - 44, height - 44);

  for (const obstacle of state.obstacles) {
    drawObstacle(context, obstacle);
  }
}

function drawObstacle(context: CanvasRenderingContext2D, obstacle: Obstacle) {
  context.save();
  context.translate(obstacle.x, obstacle.y);

  context.fillStyle = "rgba(52, 31, 16, 0.25)";
  context.beginPath();
  context.ellipse(10, obstacle.radius * 0.55, obstacle.radius * 1.05, obstacle.radius * 0.35, 0, 0, Math.PI * 2);
  context.fill();

  if (obstacle.kind === "palm") {
    context.fillStyle = "#72431f";
    context.fillRect(-7, -10, 14, obstacle.radius * 1.15);
    context.fillStyle = "#245d36";
    for (let i = 0; i < 7; i += 1) {
      context.rotate((Math.PI * 2) / 7);
      context.beginPath();
      context.ellipse(0, -obstacle.radius * 0.45, obstacle.radius * 0.22, obstacle.radius * 0.75, 0, 0, Math.PI * 2);
      context.fill();
    }
  } else if (obstacle.kind === "ruin") {
    context.fillStyle = "#6e5033";
    context.fillRect(-obstacle.radius, -obstacle.radius * 0.55, obstacle.radius * 2, obstacle.radius * 1.1);
    context.fillStyle = "#4f3521";
    context.fillRect(-obstacle.radius * 0.7, -obstacle.radius * 0.28, obstacle.radius * 0.32, obstacle.radius * 0.83);
    context.fillRect(obstacle.radius * 0.2, -obstacle.radius * 0.28, obstacle.radius * 0.32, obstacle.radius * 0.83);
    context.strokeStyle = "rgba(255,255,255,0.12)";
    context.lineWidth = 5;
    context.strokeRect(-obstacle.radius, -obstacle.radius * 0.55, obstacle.radius * 2, obstacle.radius * 1.1);
  } else {
    const gradient = context.createRadialGradient(-10, -16, 5, 0, 0, obstacle.radius);
    gradient.addColorStop(0, "#a98058");
    gradient.addColorStop(1, "#5a3b25");
    context.fillStyle = gradient;
    context.beginPath();
    context.ellipse(0, 0, obstacle.radius, obstacle.radius * 0.76, -0.2, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
}

function drawPlayers(context: CanvasRenderingContext2D, players: Player[], playerId: string) {
  for (const player of players) {
    context.save();
    context.translate(player.x, player.y);

    context.fillStyle = "rgba(39, 24, 12, 0.28)";
    context.beginPath();
    context.ellipse(7, 20, 24, 11, 0, 0, Math.PI * 2);
    context.fill();

    if (player.id === playerId) {
      context.strokeStyle = "#fff1ba";
      context.lineWidth = 4;
      context.beginPath();
      context.ellipse(0, 12, 30, 14, 0, 0, Math.PI * 2);
      context.stroke();
    }

    context.globalAlpha = player.alive ? 1 : 0.38;
    context.fillStyle = player.hit ? "#ffffff" : player.color;
    context.beginPath();
    context.arc(0, 0, 18, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = "#2d1a10";
    context.beginPath();
    context.arc(-6, -4, 3, 0, Math.PI * 2);
    context.arc(7, -4, 3, 0, Math.PI * 2);
    context.fill();

    context.globalAlpha = 1;
    context.fillStyle = "rgba(40, 24, 12, 0.78)";
    context.fillRect(-25, -38, 50, 7);
    context.fillStyle = player.hp > 35 ? "#22c55e" : "#ef4444";
    context.fillRect(-25, -38, Math.max(0, player.hp / 2), 7);

    context.font = "700 14px Inter, system-ui, sans-serif";
    context.textAlign = "center";
    context.fillStyle = "#fff5d7";
    context.strokeStyle = "rgba(35,20,10,0.85)";
    context.lineWidth = 4;
    const label = player.alive ? player.name : `${Math.ceil(player.respawnIn / 1000)}s`;
    context.strokeText(label, 0, -47);
    context.fillText(label, 0, -47);

    context.restore();
  }
}

function drawProjectiles(context: CanvasRenderingContext2D, projectiles: Projectile[]) {
  for (const projectile of projectiles) {
    const gradient = context.createRadialGradient(projectile.x, projectile.y, 2, projectile.x, projectile.y, 20);
    gradient.addColorStop(0, "#fff7a8");
    gradient.addColorStop(0.42, "#fb923c");
    gradient.addColorStop(1, "rgba(239,68,68,0)");
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(projectile.x, projectile.y, 22, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = "#fff4b8";
    context.beginPath();
    context.arc(projectile.x, projectile.y, projectile.radius, 0, Math.PI * 2);
    context.fill();
  }
}

function drawBursts(context: CanvasRenderingContext2D, bursts: Burst[]) {
  for (const burst of bursts) {
    const alpha = Math.max(0, 1 - burst.progress);
    context.strokeStyle = `rgba(255, 240, 186, ${alpha})`;
    context.fillStyle = `rgba(176, 111, 48, ${alpha * 0.35})`;
    context.lineWidth = 7;
    context.beginPath();
    context.arc(burst.x, burst.y, burst.radius * (0.35 + burst.progress * 0.75), 0, Math.PI * 2);
    context.fill();
    context.stroke();

    context.fillStyle = `rgba(255, 232, 170, ${alpha})`;
    for (let i = 0; i < 10; i += 1) {
      const angle = i * 0.92 + burst.progress * 2;
      const distance = burst.radius * burst.progress * (0.4 + (i % 3) * 0.18);
      context.beginPath();
      context.arc(burst.x + Math.cos(angle) * distance, burst.y + Math.sin(angle) * distance, 4, 0, Math.PI * 2);
      context.fill();
    }
  }
}

function getView(width: number, height: number, arena: { width: number; height: number }) {
  const scale = Math.min(width / arena.width, height / arena.height);
  return {
    scale,
    offsetX: (width - arena.width * scale) / 2,
    offsetY: (height - arena.height * scale) / 2
  };
}

function screenToWorld(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  arena: { width: number; height: number }
) {
  const rect = canvas.getBoundingClientRect();
  const view = getView(rect.width, rect.height, arena);
  const x = (clientX - rect.left - view.offsetX) / view.scale;
  const y = (clientY - rect.top - view.offsetY) / view.scale;

  return {
    x: Math.max(0, Math.min(arena.width, x)),
    y: Math.max(0, Math.min(arena.height, y))
  };
}
