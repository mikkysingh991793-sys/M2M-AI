import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Plus,
  RefreshCw,
  RotateCcw,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { gameAudio } from '../gameAudio';

export type MultiplayerMode = 'ws_chess' | 'ws_pong';

interface MultiplayerChessArenaProps {
  mode: MultiplayerMode;
  playerName: string;
  onGameOver: (finalScore: number, levelReached: number, modeUsed: 'single' | 'multiplayer') => void;
}

type PieceColor = 'w' | 'b';
type PieceType = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';
type ChessPiece = `${PieceColor}${PieceType}` | null;
type PlayMode = 'online' | 'local_pvp' | 'practice_ai';

interface ChessMove {
  from: [number, number];
  to: [number, number];
  notation: string;
  captured: ChessPiece;
}

const UNICODE_PIECES: Record<Exclude<ChessPiece, null>, string> = {
  wK: '♔',
  wQ: '♕',
  wR: '♖',
  wB: '♗',
  wN: '♘',
  wP: '♙',
  bK: '♚',
  bQ: '♛',
  bR: '♜',
  bB: '♝',
  bN: '♞',
  bP: '♟',
};

const PIECE_VALUES: Record<PieceType, number> = {
  P: 100,
  N: 320,
  B: 330,
  R: 500,
  Q: 900,
  K: 10000,
};

function createInitialChessBoard(): ChessPiece[][] {
  return [
    ['bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR'],
    ['bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP'],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    ['wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP'],
    ['wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR'],
  ];
}

function cloneBoard(board: ChessPiece[][]): ChessPiece[][] {
  return board.map((row) => [...row]);
}

function pieceColor(p: ChessPiece): PieceColor | null {
  if (!p) return null;
  return p[0] as PieceColor;
}

function pseudoLegalTargets(board: ChessPiece[][], r: number, c: number): [number, number][] {
  const piece = board[r][c];
  if (!piece) return [];
  const color = piece[0] as PieceColor;
  const kind = piece[1] as PieceType;
  const enemy: PieceColor = color === 'w' ? 'b' : 'w';
  const moves: [number, number][] = [];

  const inBounds = (nr: number, nc: number) => nr >= 0 && nr < 8 && nc >= 0 && nc < 8;

  if (kind === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    if (inBounds(r + dir, c) && !board[r + dir][c]) {
      moves.push([r + dir, c]);
      if (r === startRow && !board[r + 2 * dir][c]) {
        moves.push([r + 2 * dir, c]);
      }
    }
    for (const dc of [-1, 1]) {
      const nr = r + dir;
      const nc = c + dc;
      if (inBounds(nr, nc) && pieceColor(board[nr][nc]) === enemy) {
        moves.push([nr, nc]);
      }
    }
    return moves;
  }

  if (kind === 'N') {
    const jumps = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of jumps) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc) && pieceColor(board[nr][nc]) !== color) {
        moves.push([nr, nc]);
      }
    }
    return moves;
  }

  if (kind === 'K') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc) && pieceColor(board[nr][nc]) !== color) {
          moves.push([nr, nc]);
        }
      }
    }
    return moves;
  }

  const dirs: [number, number][] = [];
  if (kind === 'R' || kind === 'Q') {
    dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
  }
  if (kind === 'B' || kind === 'Q') {
    dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  }

  for (const [dr, dc] of dirs) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const targetColor = pieceColor(board[nr][nc]);
      if (!targetColor) {
        moves.push([nr, nc]);
      } else {
        if (targetColor === enemy) moves.push([nr, nc]);
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return moves;
}

function isKingInCheck(board: ChessPiece[][], color: PieceColor): boolean {
  let kr = -1;
  let kc = -1;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c] === `${color}K`) {
        kr = r;
        kc = c;
        break;
      }
    }
  }
  if (kr === -1) return true;
  const enemy: PieceColor = color === 'w' ? 'b' : 'w';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (pieceColor(board[r][c]) === enemy) {
        const attacks = pseudoLegalTargets(board, r, c);
        if (attacks.some(([ar, ac]) => ar === kr && ac === kc)) {
          return true;
        }
      }
    }
  }
  return false;
}

function applyChessMove(board: ChessPiece[][], from: [number, number], to: [number, number]): {
  next: ChessPiece[][];
  captured: ChessPiece;
} {
  const next = cloneBoard(board);
  const moving = next[from[0]][from[1]];
  const captured = next[to[0]][to[1]];
  next[from[0]][from[1]] = null;
  if (moving === 'wP' && to[0] === 0) {
    next[to[0]][to[1]] = 'wQ';
  } else if (moving === 'bP' && to[0] === 7) {
    next[to[0]][to[1]] = 'bQ';
  } else {
    next[to[0]][to[1]] = moving;
  }
  return { next, captured };
}

function legalTargets(board: ChessPiece[][], r: number, c: number): [number, number][] {
  const p = board[r][c];
  if (!p) return [];
  const color = p[0] as PieceColor;
  return pseudoLegalTargets(board, r, c).filter(([nr, nc]) => {
    const { next } = applyChessMove(board, [r, c], [nr, nc]);
    return !isKingInCheck(next, color);
  });
}

function hasAnyLegalMove(board: ChessPiece[][], color: PieceColor): boolean {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (pieceColor(board[r][c]) === color && legalTargets(board, r, c).length > 0) {
        return true;
      }
    }
  }
  return false;
}

function squareNotation(r: number, c: number): string {
  return `${'abcdefgh'[c]}${8 - r}`;
}

function algebraicToCoords(sq: string): [number, number] | null {
  if (!/^[a-h][1-8]$/.test(sq)) return null;
  const c = 'abcdefgh'.indexOf(sq[0]);
  const r = 8 - Number(sq[1]);
  return [r, c];
}

export function MultiplayerChessArena({
  mode,
  playerName,
  onGameOver,
}: MultiplayerChessArenaProps) {
  const [playMode, setPlayMode] = useState<PlayMode>('practice_ai');
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [roomId, setRoomId] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [mySide, setMySide] = useState<PieceColor>('w');
  const mySideRef = useRef<PieceColor>('w');
  const [roomPlayers, setRoomPlayers] = useState<{ name: string; side: PieceColor }[]>([]);
  const [wsError, setWsError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  // Chess state
  const [board, setBoard] = useState<ChessPiece[][]>(() => createInitialChessBoard());
  const [turn, setTurn] = useState<PieceColor>('w');
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [moveLog, setMoveLog] = useState<ChessMove[]>([]);
  const [statusBanner, setStatusBanner] = useState('White to move');
  const [matchFinished, setMatchFinished] = useState(false);

  // Pong state
  const pongCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pongScore, setPongScore] = useState({ p1: 0, p2: 0, rally: 0 });
  const pongStateRef = useRef({
    ballX: 350,
    ballY: 200,
    vx: 260,
    vy: 170,
    p1Y: 160,
    p2Y: 160,
    p1Score: 0,
    p2Score: 0,
    rally: 0,
  });

  const cleanPlayerName = (playerName || 'Player').trim().slice(0, 24);

  const disconnectWs = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setWsStatus('disconnected');
    setRoomId('');
    setRoomPlayers([]);
  }, []);

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const connectAndSend = (payload: Record<string, unknown>) => {
    setWsError(null);
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/games`;

    const sendPayload = (sock: WebSocket) => {
      sock.send(JSON.stringify(payload));
    };

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      sendPayload(wsRef.current);
      return;
    }

    disconnectWs();
    setWsStatus('connecting');
    const sock = new WebSocket(wsUrl);
    wsRef.current = sock;

    sock.onopen = () => {
      setWsStatus('connected');
      sendPayload(sock);
    };

    sock.onerror = () => {
      setWsError('Unable to reach WebSocket multiplayer server (/ws/games).');
      setWsStatus('disconnected');
    };

    sock.onclose = () => {
      setWsStatus('disconnected');
    };

    sock.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data || '{}')) as {
          type?: string;
          error?: string;
          roomCode?: string;
          side?: 'white' | 'black';
          players?: { displayName?: string; side: 'white' | 'black' }[];
          turn?: 'white' | 'black';
          move?: { from: string; to: string; notation?: string; by?: 'white' | 'black' };
          paddleY?: number;
          notice?: string;
        };

        if (msg.type === 'error') {
          setWsError(msg.error || 'Multiplayer room error.');
          return;
        }

        if (msg.type === 'joined_room' && msg.roomCode) {
          const shortSide: PieceColor = msg.side === 'black' ? 'b' : 'w';
          setRoomId(msg.roomCode);
          setMySide(shortSide);
          mySideRef.current = shortSide;
          setBoard(createInitialChessBoard());
          setTurn('w');
          setMoveLog([]);
          setSelected(null);
          setMatchFinished(false);
          setStatusBanner(
            shortSide === 'b'
              ? 'Joined as Black · White to move'
              : `Room ${msg.roomCode} ready · Share code to invite opponent`
          );
          return;
        }

        if (msg.type === 'room_state') {
          const mappedPlayers = (msg.players || []).map((p) => ({
            name: p.displayName || 'Player',
            side: (p.side === 'black' ? 'b' : 'w') as PieceColor,
          }));
          setRoomPlayers(mappedPlayers);
          if (msg.notice) {
            setStatusBanner(msg.notice);
          } else if (mappedPlayers.length >= 2) {
            setStatusBanner((prev) =>
              prev.includes('Share code') ? 'Opponent joined · White to move' : prev
            );
          }
          return;
        }

        if (msg.type === 'chess_move_applied' && msg.move) {
          const mappedPlayers = (msg.players || []).map((p) => ({
            name: p.displayName || 'Player',
            side: (p.side === 'black' ? 'b' : 'w') as PieceColor,
          }));
          if (mappedPlayers.length > 0) setRoomPlayers(mappedPlayers);

          const myFullSide = mySideRef.current === 'b' ? 'black' : 'white';
          if (msg.move.by === myFullSide) {
            return;
          }

          const fromCoords = algebraicToCoords(msg.move.from);
          const toCoords = algebraicToCoords(msg.move.to);
          if (!fromCoords || !toCoords) return;

          setBoard((prev) => {
            const { next, captured } = applyChessMove(prev, fromCoords, toCoords);
            const nextTurn: PieceColor = msg.turn === 'black' ? 'b' : 'w';
            setTurn(nextTurn);
            setMoveLog((log) => [
              ...log,
              {
                from: fromCoords,
                to: toCoords,
                notation: msg.move?.notation || `${msg.move!.from}→${msg.move!.to}`,
                captured,
              },
            ]);
            const inCheck = isKingInCheck(next, nextTurn);
            const anyMoves = hasAnyLegalMove(next, nextTurn);
            if (!anyMoves) {
              setMatchFinished(true);
              setStatusBanner(
                inCheck ? `Checkmate! ${nextTurn === 'w' ? 'Black' : 'White'} wins` : 'Stalemate Draw'
              );
            } else {
              setStatusBanner(
                `${nextTurn === 'w' ? 'White' : 'Black'} to move${inCheck ? ' (CHECK!)' : ''}`
              );
            }
            gameAudio.playMove();
            return next;
          });
          return;
        }

        if (msg.type === 'pong_sync' && typeof msg.paddleY === 'number') {
          pongStateRef.current.p2Y = Math.max(0, Math.min(320, msg.paddleY));
          return;
        }

        if (msg.type === 'rematch_started') {
          setBoard(createInitialChessBoard());
          setTurn('w');
          setMoveLog([]);
          setSelected(null);
          setMatchFinished(false);
          setStatusBanner('Rematch started · White to move');
          return;
        }
      } catch {
        // Ignore malformed server payload
      }
    };
  };

  const resetLocalChess = () => {
    setBoard(createInitialChessBoard());
    setTurn('w');
    setSelected(null);
    setMoveLog([]);
    setMatchFinished(false);
    setStatusBanner('White to move');
  };

  const executeLocalOrOnlineMove = useCallback(
    (from: [number, number], to: [number, number], isRemote = false) => {
      const { next, captured } = applyChessMove(board, from, to);
      const nextTurn: PieceColor = turn === 'w' ? 'b' : 'w';
      const notation = `${squareNotation(from[0], from[1])}${captured ? '×' : '→'}${squareNotation(to[0], to[1])}`;

      setBoard(next);
      setTurn(nextTurn);
      setSelected(null);
      setMoveLog((prev) => [...prev, { from, to, notation, captured }]);
      gameAudio.playMove();

      const inCheck = isKingInCheck(next, nextTurn);
      const anyMove = hasAnyLegalMove(next, nextTurn);

      if (playMode === 'online' && !isRemote && wsRef.current?.readyState === WebSocket.OPEN) {
        const winnerFull = !anyMove
          ? inCheck
            ? turn === 'w'
              ? 'white'
              : 'black'
            : 'draw'
          : undefined;
        wsRef.current.send(
          JSON.stringify({
            type: 'chess_move',
            from: squareNotation(from[0], from[1]),
            to: squareNotation(to[0], to[1]),
            notation,
            ...(winnerFull ? { winner: winnerFull } : {}),
          })
        );
      }

      if (!anyMove) {
        setMatchFinished(true);
        const winnerColor = turn;
        const winLabel = inCheck ? `Checkmate! ${winnerColor === 'w' ? 'White' : 'Black'} wins` : 'Stalemate Draw';
        setStatusBanner(winLabel);
        gameAudio.playWin();
        const finalScore = inCheck ? (winnerColor === 'w' ? 1200 : 300) + moveLog.length * 10 : 500;
        onGameOver(finalScore, Math.max(1, Math.floor(moveLog.length / 4)), playMode === 'online' ? 'multiplayer' : 'single');
      } else {
        setStatusBanner(`${nextTurn === 'w' ? 'White' : 'Black'} to move${inCheck ? ' (CHECK!)' : ''}`);
      }
    },
    [board, turn, playMode, moveLog.length, onGameOver]
  );

  // Heuristic Black reply ONLY when user intentionally chose "Practice vs Engine (Offline)"
  useEffect(() => {
    if (mode !== 'ws_chess' || playMode !== 'practice_ai' || turn !== 'b' || matchFinished) {
      return;
    }
    const timer = setTimeout(() => {
      let bestMove: { from: [number, number]; to: [number, number]; score: number } | null = null;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if (pieceColor(board[r][c]) !== 'b') continue;
          const targets = legalTargets(board, r, c);
          for (const [nr, nc] of targets) {
            const targetPiece = board[nr][nc];
            const captureWeight = targetPiece ? PIECE_VALUES[targetPiece[1] as PieceType] : 0;
            const centerBias = 4 - (Math.abs(3.5 - nr) + Math.abs(3.5 - nc)) * 0.4;
            const score = captureWeight + centerBias + Math.random() * 6;
            if (!bestMove || score > bestMove.score) {
              bestMove = { from: [r, c], to: [nr, nc], score };
            }
          }
        }
      }
      if (bestMove) {
        executeLocalOrOnlineMove(bestMove.from, bestMove.to);
      }
    }, 360);
    return () => clearTimeout(timer);
  }, [mode, playMode, turn, matchFinished, board, executeLocalOrOnlineMove]);

  const highlightedTargets = useMemo(() => {
    if (!selected) return new Set<string>();
    return new Set(legalTargets(board, selected[0], selected[1]).map(([r, c]) => `${r}-${c}`));
  }, [board, selected]);

  const handleSquareClick = (r: number, c: number) => {
    if (matchFinished) return;
    if (playMode === 'online' && turn !== mySide) return;
    if (playMode === 'practice_ai' && turn !== 'w') return;

    const clicked = board[r][c];
    if (selected) {
      if (highlightedTargets.has(`${r}-${c}`)) {
        executeLocalOrOnlineMove(selected, [r, c]);
        return;
      }
      if (selected[0] === r && selected[1] === c) {
        setSelected(null);
        return;
      }
    }

    if (pieceColor(clicked) === turn) {
      setSelected([r, c]);
    } else {
      setSelected(null);
    }
  };

  // HyperPong 60FPS loop
  useEffect(() => {
    if (mode !== 'ws_pong') return;
    const canvas = pongCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let last = performance.now();

    const step = (now: number) => {
      rafId = requestAnimationFrame(step);
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;

      const s = pongStateRef.current;
      s.ballX += s.vx * dt;
      s.ballY += s.vy * dt;

      if (s.ballY < 10) {
        s.ballY = 10;
        s.vy = Math.abs(s.vy);
      } else if (s.ballY > 390) {
        s.ballY = 390;
        s.vy = -Math.abs(s.vy);
      }

      // When offline solo mode, right paddle tracks ball gently; online uses remote socket state
      if (playMode !== 'online') {
        const target = s.ballY - 40;
        s.p2Y += (target - s.p2Y) * Math.min(1, dt * 4.2);
        s.p2Y = Math.max(0, Math.min(320, s.p2Y));
      }

      // Left paddle bounce
      if (s.ballX <= 28 && s.ballX >= 14 && s.ballY >= s.p1Y && s.ballY <= s.p1Y + 80) {
        s.ballX = 29;
        s.vx = Math.abs(s.vx) * 1.03;
        s.rally += 1;
        gameAudio.playMove();
        setPongScore({ p1: s.p1Score, p2: s.p2Score, rally: s.rally });
      }
      // Right paddle bounce
      if (s.ballX >= 672 && s.ballX <= 686 && s.ballY >= s.p2Y && s.ballY <= s.p2Y + 80) {
        s.ballX = 671;
        s.vx = -Math.abs(s.vx) * 1.03;
        s.rally += 1;
        gameAudio.playMove();
        setPongScore({ p1: s.p1Score, p2: s.p2Score, rally: s.rally });
      }

      if (s.ballX < 0) {
        s.p2Score += 1;
        s.ballX = 350;
        s.ballY = 200;
        s.vx = 250;
        s.vy = (Math.random() - 0.5) * 260;
        s.rally = 0;
        gameAudio.playHit();
        setPongScore({ p1: s.p1Score, p2: s.p2Score, rally: s.rally });
      } else if (s.ballX > 700) {
        s.p1Score += 1;
        s.ballX = 350;
        s.ballY = 200;
        s.vx = -250;
        s.vy = (Math.random() - 0.5) * 260;
        s.rally = 0;
        gameAudio.playPickup();
        setPongScore({ p1: s.p1Score, p2: s.p2Score, rally: s.rally });
      }

      // Draw court
      ctx.fillStyle = '#0D1326';
      ctx.fillRect(0, 0, 700, 400);

      ctx.strokeStyle = 'rgba(22, 199, 223, 0.25)';
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(350, 0);
      ctx.lineTo(350, 400);
      ctx.stroke();
      ctx.setLineDash([]);

      // Left paddle (electric cyan)
      ctx.fillStyle = '#16C7DF';
      ctx.fillRect(14, s.p1Y, 12, 80);

      // Right paddle (violet)
      ctx.fillStyle = '#8055F7';
      ctx.fillRect(674, s.p2Y, 12, 80);

      // Ball
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(s.ballX, s.ballY, 8, 0, Math.PI * 2);
      ctx.fill();
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [mode, playMode]);

  const handlePongPointerMove = (clientY: number) => {
    const canvas = pongCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const relY = ((clientY - rect.top) / rect.height) * 400 - 40;
    const clamped = Math.max(0, Math.min(320, relY));
    pongStateRef.current.p1Y = clamped;
    if (playMode === 'online' && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'pong_sync', paddleY: clamped }));
    }
  };

  return (
    <div className="space-y-4">
      {/* Mode Selector: Transparently labels Offline AI vs Local vs Real WebSocket Online */}
      <div className="grid sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => {
            disconnectWs();
            setPlayMode('practice_ai');
          }}
          className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
            playMode === 'practice_ai'
              ? 'm2m-gradient-primary text-white border-transparent'
              : 'bg-[#172038] text-[#A4ADC2] border-white/12 hover:text-white'
          }`}
        >
          <Cpu className="w-4 h-4" />
          <span>Practice vs AI (Offline)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            disconnectWs();
            setPlayMode('local_pvp');
          }}
          className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
            playMode === 'local_pvp'
              ? 'm2m-gradient-primary text-white border-transparent'
              : 'bg-[#172038] text-[#A4ADC2] border-white/12 hover:text-white'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Local Pass &amp; Play</span>
        </button>

        <button
          type="button"
          onClick={() => setPlayMode('online')}
          className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
            playMode === 'online'
              ? 'm2m-gradient-primary text-white border-transparent'
              : 'bg-[#172038] text-[#A4ADC2] border-white/12 hover:text-white'
          }`}
        >
          <Wifi className="w-4 h-4" />
          <span>Online Room (/ws/games)</span>
        </button>
      </div>

      {/* Real WebSocket Room Panel */}
      {playMode === 'online' && (
        <div className="p-4 rounded-xl bg-[#101629] border border-[#16C7DF]/30 text-white space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              {wsStatus === 'connected' ? (
                <Wifi className="w-4 h-4 text-emerald-400" />
              ) : (
                <WifiOff className="w-4 h-4 text-amber-400" />
              )}
              <span className="font-semibold">
                {roomId
                  ? `Connected Room: ${roomId} (You: ${mySide === 'w' ? 'White / Left' : 'Black / Right'})`
                  : 'Create a 6-character room or join an opponent room code'}
              </span>
            </div>

            {roomId && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    wsRef.current?.send(JSON.stringify({ type: 'rematch' }))
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#172038] border border-white/15 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Rematch</span>
                </button>
                <button
                  type="button"
                  onClick={disconnectWs}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 text-xs font-semibold"
                >
                  Leave Room
                </button>
              </div>
            )}
          </div>

          {!roomId && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  connectAndSend({
                    type: 'create_room',
                    gameType: mode === 'ws_pong' ? 'pong_rally' : 'chess',
                    displayName: cleanPlayerName,
                  })
                }
                className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Create Online Room</span>
              </button>

              <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="Enter 6-char room code"
                  maxLength={8}
                  className="min-h-[42px] flex-1 px-3 py-1.5 rounded-xl bg-[#172038] border border-white/15 text-xs font-mono uppercase text-white focus:outline-none focus:ring-2 focus:ring-[#16C7DF]"
                />
                <button
                  type="button"
                  onClick={() =>
                    connectAndSend({
                      type: 'join_room',
                      roomCode: joinCodeInput.trim(),
                      displayName: cleanPlayerName,
                    })
                  }
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#16C7DF] text-[#101629] text-xs font-bold"
                >
                  Join
                </button>
              </div>
            </div>
          )}

          {roomPlayers.length > 0 && (
            <div className="flex flex-wrap gap-3 text-xs text-[#A4ADC2]">
              {roomPlayers.map((p, idx) => (
                <span key={`${p.name}-${idx}`} className="px-2.5 py-1 rounded-lg bg-[#172038] border border-white/10">
                  {p.side === 'w' ? '♔ White' : '♚ Black'}: <strong className="text-white">{p.name}</strong>
                </span>
              ))}
            </div>
          )}

          {wsError && <p className="text-xs text-rose-400">{wsError}</p>}
        </div>
      )}

      {/* Chess Board OR HyperPong Canvas */}
      {mode === 'ws_chess' ? (
        <div className="grid lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 flex flex-col items-center">
            <div className="w-full max-w-[520px] flex items-center justify-between mb-2 px-1 text-xs font-semibold text-[#101629] dark:text-white">
              <span>{statusBanner}</span>
              <button
                type="button"
                onClick={resetLocalChess}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E8ECF5] dark:bg-[#172038] text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <div className="w-full max-w-[520px] aspect-square grid grid-cols-8 rounded-2xl overflow-hidden border-2 border-[#8055F7]/50 shadow-2xl select-none">
              {board.map((row, r) =>
                row.map((piece, c) => {
                  const darkSq = (r + c) % 2 === 1;
                  const isSel = selected?.[0] === r && selected?.[1] === c;
                  const isLegalTarget = highlightedTargets.has(`${r}-${c}`);

                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      onClick={() => handleSquareClick(r, c)}
                      aria-label={`Square ${squareNotation(r, c)}`}
                      className={`relative flex items-center justify-center text-2xl sm:text-3xl md:text-4xl transition-colors ${
                        isSel
                          ? 'bg-[#8055F7] text-white'
                          : isLegalTarget
                            ? 'bg-[#16C7DF]/45 ring-2 ring-inset ring-[#16C7DF]'
                            : darkSq
                              ? 'bg-[#172038]'
                              : 'bg-[#2B395B]'
                      }`}
                    >
                      {piece && (
                        <span
                          className={
                            piece.startsWith('w')
                              ? 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]'
                              : 'text-[#7CE8F7] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]'
                          }
                        >
                          {UNICODE_PIECES[piece]}
                        </span>
                      )}
                      {isLegalTarget && !piece && (
                        <span className="w-3 h-3 rounded-full bg-[#16C7DF]" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-4 rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#101629] dark:text-white">Move History</h4>
              <span className="text-xs font-mono text-[#525E7A] dark:text-[#A4ADC2]">
                {moveLog.length} ply
              </span>
            </div>
            <div className="max-h-[300px] overflow-y-auto space-y-1 text-xs font-mono">
              {moveLog.length === 0 ? (
                <p className="text-[#525E7A] dark:text-[#A4ADC2]">Select any White piece to begin.</p>
              ) : (
                moveLog.map((m, i) => (
                  <div
                    key={`${m.notation}-${i}`}
                    className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-[#F6F8FC] dark:bg-[#101629]"
                  >
                    <span className="text-[#525E7A] dark:text-[#A4ADC2]">
                      #{i + 1} {i % 2 === 0 ? 'White' : 'Black'}
                    </span>
                    <strong className="text-[#101629] dark:text-[#16C7DF]">{m.notation}</strong>
                  </div>
                ))
              )}
            </div>

            {moveLog.length >= 2 && !matchFinished && (
              <button
                type="button"
                onClick={() => {
                  const pts = Math.max(150, moveLog.length * 45);
                  onGameOver(pts, 1, playMode === 'online' ? 'multiplayer' : 'single');
                }}
                className="w-full min-h-[42px] rounded-xl border border-[#16C7DF]/40 text-xs font-bold text-[#0B8294] dark:text-[#16C7DF] hover:bg-[#16C7DF]/10"
              >
                Finish &amp; Save Match Score
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#101629] border border-white/12 text-white text-xs sm:text-sm font-mono">
            <span>
              YOU: <strong className="text-[#16C7DF]">{pongScore.p1}</strong>
            </span>
            <span>
              RALLY: <strong className="text-amber-300">{pongScore.rally}</strong>
            </span>
            <span>
              OPPONENT: <strong className="text-[#8055F7]">{pongScore.p2}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                const total = Math.max(50, pongScore.p1 * 150 + pongScore.rally * 25);
                onGameOver(total, Math.max(1, pongScore.p1), playMode === 'online' ? 'multiplayer' : 'single');
              }}
              className="px-3 py-1 rounded-lg bg-[#16C7DF] text-[#101629] text-xs font-bold"
            >
              Submit Rally
            </button>
          </div>

          <canvas
            ref={pongCanvasRef}
            width={700}
            height={400}
            onPointerMove={(e) => handlePongPointerMove(e.clientY)}
            onTouchMove={(e) => {
              if (e.touches[0]) handlePongPointerMove(e.touches[0].clientY);
            }}
            className="w-full aspect-[7/4] rounded-2xl border border-[#16C7DF]/35 bg-[#0D1326] touch-none cursor-ns-resize"
          />
        </div>
      )}
    </div>
  );
}
