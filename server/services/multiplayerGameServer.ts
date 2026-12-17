import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';

export type MultiplayerGameType = 'chess' | 'pong_rally';

interface RoomPlayer {
  playerId: string;
  displayName: string;
  side: 'white' | 'black';
  ws: WebSocket;
  joinedAt: number;
}

interface GameRoomState {
  roomCode: string;
  gameType: MultiplayerGameType;
  players: RoomPlayer[];
  turn: 'white' | 'black';
  moveHistory: string[];
  lastMove: { from: string; to: string; piece?: string } | null;
  winner: 'white' | 'black' | 'draw' | null;
  createdAt: number;
  updatedAt: number;
}

const rooms = new Map<string, GameRoomState>();

function safeSend(ws: WebSocket, data: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function generateRoomCode(): string {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function cleanupStaleRooms(): void {
  const cutoff = Date.now() - 45 * 60 * 1000;
  for (const [code, room] of rooms.entries()) {
    if (room.updatedAt < cutoff || room.players.length === 0) {
      rooms.delete(code);
    }
  }
}

function broadcastRoomState(room: GameRoomState, extraEvent?: Record<string, unknown>): void {
  const payload = {
    type: 'room_state',
    roomCode: room.roomCode,
    gameType: room.gameType,
    turn: room.turn,
    moveCount: room.moveHistory.length,
    moveHistory: room.moveHistory.slice(-40),
    lastMove: room.lastMove,
    winner: room.winner,
    players: room.players.map((p) => ({
      playerId: p.playerId,
      displayName: p.displayName,
      side: p.side,
    })),
    ...(extraEvent || {}),
  };

  for (const p of room.players) {
    safeSend(p.ws, payload);
  }
}

export function getMultiplayerStats(): {
  activeRooms: number;
  connectedPlayers: number;
} {
  cleanupStaleRooms();
  let connectedPlayers = 0;
  for (const r of rooms.values()) {
    connectedPlayers += r.players.length;
  }
  return {
    activeRooms: rooms.size,
    connectedPlayers,
  };
}

export function createMultiplayerGamesHandler(): (
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer
) => void {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
  });

  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const p of room.players) {
        if (p.ws.readyState === WebSocket.OPEN) {
          p.ws.ping();
        }
      }
    }
  }, 25_000);
  heartbeat.unref?.();

  wss.on('connection', (ws) => {
    let activeRoomCode: string | null = null;
    let activePlayerId: string | null = null;

    const detachFromRoom = () => {
      if (!activeRoomCode || !activePlayerId) return;
      const room = rooms.get(activeRoomCode);
      if (room) {
        room.players = room.players.filter((p) => p.playerId !== activePlayerId);
        room.updatedAt = Date.now();
        if (room.players.length === 0) {
          rooms.delete(activeRoomCode);
        } else {
          broadcastRoomState(room, { notice: 'Opponent disconnected from room.' });
        }
      }
      activeRoomCode = null;
      activePlayerId = null;
    };

    ws.on('close', detachFromRoom);
    ws.on('error', detachFromRoom);

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        safeSend(ws, { type: 'error', error: 'Invalid multiplayer message JSON.' });
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'ping') {
        safeSend(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (type === 'create_room') {
        detachFromRoom();
        cleanupStaleRooms();

        const gameType: MultiplayerGameType =
          msg.gameType === 'pong_rally' ? 'pong_rally' : 'chess';
        const displayName =
          typeof msg.displayName === 'string' && msg.displayName.trim()
            ? msg.displayName.trim().slice(0, 40)
            : 'Player 1';

        const roomCode = generateRoomCode();
        const playerId = `p_${crypto.randomBytes(4).toString('hex')}`;
        const player: RoomPlayer = {
          playerId,
          displayName,
          side: 'white',
          ws,
          joinedAt: Date.now(),
        };

        const room: GameRoomState = {
          roomCode,
          gameType,
          players: [player],
          turn: 'white',
          moveHistory: [],
          lastMove: null,
          winner: null,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        rooms.set(roomCode, room);
        activeRoomCode = roomCode;
        activePlayerId = playerId;

        safeSend(ws, {
          type: 'joined_room',
          roomCode,
          playerId,
          side: 'white',
          gameType,
        });
        broadcastRoomState(room, { notice: 'Room created. Share room code with your friend.' });
        return;
      }

      if (type === 'join_room') {
        detachFromRoom();
        const rawCode = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
        const room = rooms.get(rawCode);
        if (!room) {
          safeSend(ws, { type: 'error', error: `Room "${rawCode}" not found or expired.` });
          return;
        }
        if (room.players.length >= 2) {
          safeSend(ws, { type: 'error', error: `Room "${rawCode}" is already full (2/2 players).` });
          return;
        }

        const displayName =
          typeof msg.displayName === 'string' && msg.displayName.trim()
            ? msg.displayName.trim().slice(0, 40)
            : 'Player 2';
        const assignedSide: 'white' | 'black' = room.players.some((p) => p.side === 'white')
          ? 'black'
          : 'white';
        const playerId = `p_${crypto.randomBytes(4).toString('hex')}`;

        room.players.push({
          playerId,
          displayName,
          side: assignedSide,
          ws,
          joinedAt: Date.now(),
        });
        room.updatedAt = Date.now();
        activeRoomCode = rawCode;
        activePlayerId = playerId;

        safeSend(ws, {
          type: 'joined_room',
          roomCode: rawCode,
          playerId,
          side: assignedSide,
          gameType: room.gameType,
        });
        broadcastRoomState(room, { notice: `${displayName} joined as ${assignedSide}!` });
        return;
      }

      if (!activeRoomCode || !activePlayerId) {
        safeSend(ws, { type: 'error', error: 'Create or join a multiplayer room first.' });
        return;
      }
      const room = rooms.get(activeRoomCode);
      if (!room) {
        safeSend(ws, { type: 'error', error: 'Active room no longer exists.' });
        return;
      }
      const sender = room.players.find((p) => p.playerId === activePlayerId);
      if (!sender) return;

      if (type === 'chess_move' && room.gameType === 'chess') {
        if (room.players.length < 2) {
          safeSend(ws, { type: 'error', error: 'Waiting for opponent to join room.' });
          return;
        }
        if (room.winner) {
          safeSend(ws, { type: 'error', error: 'Match already completed. Start a rematch.' });
          return;
        }
        if (room.turn !== sender.side) {
          safeSend(ws, { type: 'error', error: `Wait for ${room.turn}'s turn.` });
          return;
        }
        const from = typeof msg.from === 'string' ? msg.from.slice(0, 6) : '';
        const to = typeof msg.to === 'string' ? msg.to.slice(0, 6) : '';
        const notation = typeof msg.notation === 'string' ? msg.notation.slice(0, 24) : `${from}->${to}`;
        const piece = typeof msg.piece === 'string' ? msg.piece.slice(0, 16) : '';
        if (!/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) {
          safeSend(ws, { type: 'error', error: 'Invalid chess square coordinates.' });
          return;
        }

        room.moveHistory.push(notation);
        room.lastMove = { from, to, piece };
        room.turn = room.turn === 'white' ? 'black' : 'white';
        if (msg.winner === 'white' || msg.winner === 'black' || msg.winner === 'draw') {
          room.winner = msg.winner;
        }
        room.updatedAt = Date.now();
        broadcastRoomState(room, {
          type: 'chess_move_applied',
          move: { from, to, notation, by: sender.side },
        });
        return;
      }

      if (type === 'rematch') {
        room.turn = 'white';
        room.moveHistory = [];
        room.lastMove = null;
        room.winner = null;
        room.updatedAt = Date.now();
        broadcastRoomState(room, { type: 'rematch_started', notice: 'Rematch started!' });
        return;
      }

      if (type === 'pong_sync' && room.gameType === 'pong_rally') {
        room.updatedAt = Date.now();
        for (const p of room.players) {
          if (p.playerId !== sender.playerId) {
            safeSend(p.ws, {
              type: 'pong_sync',
              fromSide: sender.side,
              paddleY: Number(msg.paddleY) || 0.5,
              ball: msg.ball || null,
              scores: msg.scores || null,
            });
          }
        }
      }
    });
  });

  return (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  };
}
