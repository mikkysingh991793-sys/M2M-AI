import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Crosshair,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { gameAudio } from '../gameAudio';

export type PhaserMode =
  | 'phaser_starblaster'
  | 'phaser_vault'
  | 'phaser_kids_hop'
  | 'edu_math'
  | 'puzzle_matrix';

interface PhaserGameStageProps {
  mode: PhaserMode;
  onScoreChange?: (score: number, level: number) => void;
  onGameOver: (finalScore: number, levelReached: number) => void;
}

interface TouchInputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  fire: boolean;
  jump: boolean;
}

interface MathQuestionData {
  prompt: string;
  answer: number;
  choices: number[];
}

function buildMathQuestion(level: number): MathQuestionData {
  const maxBase = Math.min(20, 6 + level * 2);
  const opIdx = level >= 3 ? Math.floor(Math.random() * 3) : Math.floor(Math.random() * 2);
  let a = 2 + Math.floor(Math.random() * maxBase);
  let b = 2 + Math.floor(Math.random() * maxBase);
  let prompt = '';
  let answer = 0;

  if (opIdx === 0) {
    answer = a + b;
    prompt = `${a} + ${b}`;
  } else if (opIdx === 1) {
    if (a < b) [a, b] = [b, a];
    answer = a - b;
    prompt = `${a} - ${b}`;
  } else {
    a = 2 + Math.floor(Math.random() * Math.min(12, 4 + level));
    b = 2 + Math.floor(Math.random() * 10);
    answer = a * b;
    prompt = `${a} × ${b}`;
  }

  const wrongSet = new Set<number>([answer]);
  while (wrongSet.size < 4) {
    const delta = (Math.floor(Math.random() * 7) - 3) || 2;
    const candidate = Math.max(0, answer + delta);
    wrongSet.add(candidate);
  }
  const choices = Array.from(wrongSet).sort(() => Math.random() - 0.5);
  return { prompt, answer, choices };
}

export function PhaserGameStage({
  mode,
  onScoreChange,
  onGameOver,
}: PhaserGameStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const touchRef = useRef<TouchInputState>({
    left: false,
    right: false,
    up: false,
    down: false,
    fire: false,
    jump: false,
  });

  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [autoFire, setAutoFire] = useState(true);
  const [runSeed, setRunSeed] = useState(1);
  const [hudScore, setHudScore] = useState(0);
  const [hudLevel, setHudLevel] = useState(1);
  const [hudLives, setHudLives] = useState(3);
  const [mathChoices, setMathChoices] = useState<number[]>([]);
  const [mathPrompt, setMathPrompt] = useState('');
  const [gameEnded, setGameEnded] = useState(false);

  const autoFireRef = useRef(autoFire);
  autoFireRef.current = autoFire;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const onScoreRef = useRef(onScoreChange);
  onScoreRef.current = onScoreChange;
  const onGameOverRef = useRef(onGameOver);
  onGameOverRef.current = onGameOver;
  const mathAnswerHandlerRef = useRef<((choice: number) => void) | null>(null);

  useEffect(() => {
    gameAudio.muted = muted;
  }, [muted]);

  useEffect(() => {
    const parentEl = containerRef.current;
    if (!parentEl) return;

    setGameEnded(false);
    setPaused(false);
    setHudScore(0);
    setHudLevel(1);
    setHudLives(3);
    setMathChoices([]);
    setMathPrompt('');

    const W = 800;
    const H = 480;

    class M2MPhaserScene extends Phaser.Scene {
      private score = 0;
      private level = 1;
      private lives = 3;
      private over = false;
      private cursors: Phaser.Types.Input.Keyboard.CursorKeys | null = null;
      private wasd: {
        W?: Phaser.Input.Keyboard.Key;
        A?: Phaser.Input.Keyboard.Key;
        S?: Phaser.Input.Keyboard.Key;
        D?: Phaser.Input.Keyboard.Key;
        SPACE?: Phaser.Input.Keyboard.Key;
      } = {};

      // Mode-specific members
      private bgStars: { x: number; y: number; r: number; speed: number; shape: Phaser.GameObjects.Arc }[] = [];
      private player?: Phaser.Physics.Arcade.Sprite;
      private bullets?: Phaser.Physics.Arcade.Group;
      private enemies?: Phaser.Physics.Arcade.Group;
      private pickups?: Phaser.Physics.Arcade.Group;
      private obstacles?: Phaser.Physics.Arcade.Group;
      private portal?: Phaser.Physics.Arcade.Sprite;
      private lastFireAt = 0;
      private lastSpawnAt = 0;
      private invulnUntil = 0;
      private keysCollected = 0;
      private keysTotal = 4;
      private mathMeteor?: Phaser.GameObjects.Container;
      private mathData?: MathQuestionData;
      private mathMeteorSpeed = 52;
      private matrixGrid: boolean[][] = [];
      private matrixTiles: Phaser.GameObjects.Rectangle[][] = [];
      private matrixMoves = 0;
      private infoText?: Phaser.GameObjects.Text;

      constructor() {
        super('M2MPhaserScene');
      }

      private syncHud() {
        setHudScore(this.score);
        setHudLevel(this.level);
        setHudLives(this.lives);
        onScoreRef.current?.(this.score, this.level);
      }

      private triggerGameOver(winBonus = 0) {
        if (this.over) return;
        this.over = true;
        this.score += winBonus;
        this.syncHud();
        if (winBonus > 0) gameAudio.playWin();
        else gameAudio.playFail();
        setGameEnded(true);
        onGameOverRef.current(this.score, this.level);
      }

      private makeTextures() {
        // Ship texture
        if (!this.textures.exists('ship')) {
          const g = this.make.graphics({ x: 0, y: 0 });
          g.fillStyle(0x16c7df, 1);
          g.fillTriangle(22, 0, 44, 40, 0, 40);
          g.fillStyle(0x8055f7, 1);
          g.fillTriangle(22, 8, 34, 34, 10, 34);
          g.fillStyle(0xffffff, 1);
          g.fillCircle(22, 22, 5);
          g.generateTexture('ship', 44, 42);
          g.destroy();
        }
        // Plasma bolt
        if (!this.textures.exists('bolt')) {
          const g = this.make.graphics({ x: 0, y: 0 });
          g.fillStyle(0x16c7df, 1);
          g.fillRoundedRect(0, 0, 6, 18, 3);
          g.fillStyle(0xffffff, 1);
          g.fillRoundedRect(2, 2, 2, 14, 1);
          g.generateTexture('bolt', 6, 18);
          g.destroy();
        }
        // Drone enemy
        if (!this.textures.exists('drone')) {
          const g = this.make.graphics({ x: 0, y: 0 });
          g.fillStyle(0x8055f7, 1);
          g.fillRoundedRect(2, 4, 32, 24, 8);
          g.lineStyle(2, 0xf43f5e, 1);
          g.strokeRoundedRect(2, 4, 32, 24, 8);
          g.fillStyle(0xf43f5e, 1);
          g.fillCircle(12, 16, 4);
          g.fillCircle(24, 16, 4);
          g.generateTexture('drone', 36, 32);
          g.destroy();
        }
        // Core / Star pickup
        if (!this.textures.exists('core')) {
          const g = this.make.graphics({ x: 0, y: 0 });
          g.fillStyle(0xfacc15, 1);
          g.fillCircle(12, 12, 10);
          g.fillStyle(0xffffff, 0.9);
          g.fillCircle(9, 9, 4);
          g.generateTexture('core', 24, 24);
          g.destroy();
        }
        // Runner critter (Kids)
        if (!this.textures.exists('critter')) {
          const g = this.make.graphics({ x: 0, y: 0 });
          g.fillStyle(0x16c7df, 1);
          g.fillRoundedRect(2, 4, 36, 36, 12);
          g.fillStyle(0xffffff, 1);
          g.fillCircle(14, 18, 4);
          g.fillCircle(28, 18, 4);
          g.fillStyle(0x101629, 1);
          g.fillCircle(15, 18, 2);
          g.fillCircle(29, 18, 2);
          g.generateTexture('critter', 40, 42);
          g.destroy();
        }
        // Pillow barrier (Kids)
        if (!this.textures.exists('pillow')) {
          const g = this.make.graphics({ x: 0, y: 0 });
          g.fillStyle(0x8055f7, 1);
          g.fillRoundedRect(0, 0, 34, 42, 10);
          g.lineStyle(2, 0xc084fc, 1);
          g.strokeRoundedRect(1, 1, 32, 40, 10);
          g.generateTexture('pillow', 34, 42);
          g.destroy();
        }
        // Exit portal (Vault)
        if (!this.textures.exists('portal')) {
          const g = this.make.graphics({ x: 0, y: 0 });
          g.fillStyle(0x8055f7, 0.35);
          g.fillCircle(22, 22, 20);
          g.lineStyle(4, 0x16c7df, 1);
          g.strokeCircle(22, 22, 16);
          g.generateTexture('portal', 44, 44);
          g.destroy();
        }
      }

      create() {
        this.cameras.main.setBackgroundColor('#0D1326');
        this.makeTextures();

        // Ambient cyber starfield
        for (let i = 0; i < 42; i++) {
          const x = Math.random() * W;
          const y = Math.random() * H;
          const r = 0.8 + Math.random() * 1.8;
          const shape = this.add.circle(x, y, r, i % 3 === 0 ? 0x16c7df : 0xa4adc2, 0.35);
          this.bgStars.push({ x, y, r, speed: 20 + Math.random() * 50, shape });
        }

        if (this.input.keyboard) {
          this.cursors = this.input.keyboard.createCursorKeys();
          this.wasd = {
            W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
            A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
            S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
            D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
            SPACE: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
          };
        }

        this.infoText = this.add
          .text(16, 14, '', {
            fontFamily: 'Plus Jakarta Sans, sans-serif',
            fontSize: '14px',
            color: '#E8ECF5',
            fontStyle: 'bold',
          })
          .setDepth(20);

        if (mode === 'phaser_starblaster') {
          this.setupStarblaster();
        } else if (mode === 'phaser_vault') {
          this.setupVaultDash();
        } else if (mode === 'phaser_kids_hop') {
          this.setupKidsHop();
        } else if (mode === 'edu_math') {
          this.setupEduMath();
        } else {
          this.setupPrismMatrix();
        }

        this.syncHud();
      }

      private setupStarblaster() {
        this.player = this.physics.add.sprite(W / 2, H - 64, 'ship');
        this.player.setCollideWorldBounds(true);
        this.bullets = this.physics.add.group();
        this.enemies = this.physics.add.group();
        this.pickups = this.physics.add.group();

        this.physics.add.overlap(this.bullets, this.enemies, (bObj, eObj) => {
          const b = bObj as Phaser.Physics.Arcade.Sprite;
          const e = eObj as Phaser.Physics.Arcade.Sprite;
          if (!b.active || !e.active) return;
          b.destroy();
          e.destroy();
          gameAudio.playPickup();
          this.score += 50 * this.level;
          if (Math.random() < 0.25 && this.pickups) {
            const c = this.pickups.create(e.x, e.y, 'core') as Phaser.Physics.Arcade.Sprite;
            c.setVelocityY(120);
          }
          if (this.score >= this.level * 600) {
            this.level += 1;
            gameAudio.playWin();
          }
          this.syncHud();
        });

        this.physics.add.overlap(this.player, this.pickups, (_p, cObj) => {
          const c = cObj as Phaser.Physics.Arcade.Sprite;
          c.destroy();
          this.score += 120;
          gameAudio.playPickup();
          this.syncHud();
        });

        this.physics.add.overlap(this.player, this.enemies, (_p, eObj) => {
          const e = eObj as Phaser.Physics.Arcade.Sprite;
          e.destroy();
          if (this.time.now < this.invulnUntil) return;
          this.invulnUntil = this.time.now + 1200;
          this.lives -= 1;
          gameAudio.playHit();
          this.cameras.main.shake(120, 0.006);
          this.syncHud();
          if (this.lives <= 0) {
            this.triggerGameOver();
          }
        });

        this.infoText?.setText('STARBLASTER 2D · Destroy incoming drones & collect gold cores');
      }

      private setupVaultDash() {
        this.keysTotal = 3 + Math.min(4, this.level);
        this.keysCollected = 0;

        this.player = this.physics.add.sprite(70, H / 2, 'ship');
        this.player.setScale(0.85);
        this.player.setCollideWorldBounds(true);

        this.enemies = this.physics.add.group();
        this.pickups = this.physics.add.group();

        this.portal = this.physics.add.sprite(W - 64, H / 2, 'portal');
        this.portal.setAlpha(0.25);

        this.spawnVaultChamber();

        this.physics.add.overlap(this.player, this.pickups, (_p, kObj) => {
          const k = kObj as Phaser.Physics.Arcade.Sprite;
          k.destroy();
          this.keysCollected += 1;
          this.score += 100 * this.level;
          gameAudio.playPickup();
          if (this.keysCollected >= this.keysTotal && this.portal) {
            this.portal.setAlpha(1);
            gameAudio.playWin();
          }
          this.syncHud();
        });

        this.physics.add.overlap(this.player, this.portal, () => {
          if (this.keysCollected < this.keysTotal) return;
          this.score += 250 * this.level;
          this.level += 1;
          this.keysTotal = 3 + Math.min(4, this.level);
          this.keysCollected = 0;
          this.portal?.setAlpha(0.25);
          this.player?.setPosition(70, H / 2);
          this.spawnVaultChamber();
          gameAudio.playWin();
          this.syncHud();
        });

        this.physics.add.overlap(this.player, this.enemies, () => {
          if (this.time.now < this.invulnUntil) return;
          this.invulnUntil = this.time.now + 1300;
          this.lives -= 1;
          gameAudio.playHit();
          this.cameras.main.shake(120, 0.008);
          this.player?.setPosition(70, H / 2);
          this.syncHud();
          if (this.lives <= 0) {
            this.triggerGameOver();
          }
        });
      }

      private spawnVaultChamber() {
        this.enemies?.clear(true, true);
        this.pickups?.clear(true, true);

        for (let i = 0; i < this.keysTotal; i++) {
          const kx = 170 + Math.random() * (W - 300);
          const ky = 70 + Math.random() * (H - 140);
          this.pickups?.create(kx, ky, 'core');
        }

        const sentinelCount = Math.min(7, 2 + this.level);
        for (let i = 0; i < sentinelCount; i++) {
          const sx = 200 + Math.random() * (W - 340);
          const sy = 70 + Math.random() * (H - 140);
          const d = this.enemies?.create(sx, sy, 'drone') as Phaser.Physics.Arcade.Sprite | undefined;
          if (d) {
            const speed = 110 + this.level * 26;
            const angle = Math.random() * Math.PI * 2;
            d.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
            d.setCollideWorldBounds(true);
            d.setBounce(1, 1);
          }
        }
      }

      private setupKidsHop() {
        this.physics.world.gravity.y = 1150;
        const ground = this.add.rectangle(W / 2, H - 24, W, 48, 0x172038);
        this.physics.add.existing(ground, true);
        this.add.rectangle(W / 2, H - 48, W, 3, 0x16c7df);

        this.player = this.physics.add.sprite(130, H - 90, 'critter');
        this.player.setCollideWorldBounds(true);
        this.physics.add.collider(this.player, ground);

        this.obstacles = this.physics.add.group({ allowGravity: false });
        this.pickups = this.physics.add.group({ allowGravity: false });

        this.physics.add.overlap(this.player, this.pickups, (_p, sObj) => {
          const star = sObj as Phaser.Physics.Arcade.Sprite;
          star.destroy();
          this.score += 60;
          gameAudio.playPickup();
          if (this.score >= this.level * 360) {
            this.level += 1;
            gameAudio.playWin();
          }
          this.syncHud();
        });

        this.physics.add.overlap(this.player, this.obstacles, (_p, oObj) => {
          const obs = oObj as Phaser.Physics.Arcade.Sprite;
          obs.destroy();
          if (this.time.now < this.invulnUntil) return;
          this.invulnUntil = this.time.now + 1100;
          this.lives -= 1;
          gameAudio.playHit();
          this.syncHud();
          if (this.lives <= 0) {
            this.triggerGameOver();
          }
        });

        this.input.on('pointerdown', () => {
          touchRef.current.jump = true;
          setTimeout(() => {
            touchRef.current.jump = false;
          }, 120);
        });

        this.infoText?.setText('GALAXY CRITTER HOP (3+) · Tap or Spacebar to hop & collect stars');
      }

      private setupEduMath() {
        const shieldLine = this.add.rectangle(W / 2, H - 46, W - 40, 4, 0x16c7df);
        shieldLine.setAlpha(0.75);
        this.spawnNextMathMeteor();

        mathAnswerHandlerRef.current = (chosen: number) => {
          if (this.over || pausedRef.current || !this.mathData || !this.mathMeteor) return;
          if (chosen === this.mathData.answer) {
            gameAudio.playWin();
            const beam = this.add.line(0, 0, W / 2, H - 48, this.mathMeteor.x, this.mathMeteor.y, 0x16c7df, 1);
            beam.setLineWidth(4);
            this.time.delayedCall(150, () => beam.destroy());

            this.score += 100 * this.level;
            if (this.score >= this.level * 400) {
              this.level += 1;
            }
            this.mathMeteor.destroy();
            this.spawnNextMathMeteor();
            this.syncHud();
          } else {
            gameAudio.playHit();
            this.score = Math.max(0, this.score - 20);
            this.syncHud();
          }
        };

        this.infoText?.setText('ORBITAL MATH LAB (3+) · Select the right answer before the meteor lands');
      }

      private spawnNextMathMeteor() {
        this.mathMeteor?.destroy();
        const q = buildMathQuestion(this.level);
        this.mathData = q;
        setMathPrompt(q.prompt);
        setMathChoices(q.choices);
        this.mathMeteorSpeed = 42 + this.level * 12;

        const mx = 140 + Math.random() * (W - 280);
        const container = this.add.container(mx, 64);
        const rock = this.add.circle(0, 0, 42, 0x8055f7, 0.9);
        rock.setStrokeStyle(3, 0x16c7df);
        const label = this.add
          .text(0, 0, q.prompt, {
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: '20px',
            color: '#FFFFFF',
            fontStyle: 'bold',
          })
          .setOrigin(0.5);
        container.add([rock, label]);
        this.mathMeteor = container;
      }

      private setupPrismMatrix() {
        this.matrixMoves = 0;
        const size = 5;
        this.matrixGrid = Array.from({ length: size }, () => Array.from({ length: size }, () => true));

        // Guarantee solvability by applying valid reverse toggles from all-cyan state
        const scrambleCount = Math.min(12, 3 + this.level);
        for (let i = 0; i < scrambleCount; i++) {
          const r = Math.floor(Math.random() * size);
          const c = Math.floor(Math.random() * size);
          this.flipMatrixAt(r, c, false);
        }

        const tileSize = 62;
        const gap = 8;
        const startX = W / 2 - ((size * (tileSize + gap) - gap) / 2) + tileSize / 2;
        const startY = 110 + tileSize / 2;

        this.matrixTiles.flat().forEach((t) => t.destroy());
        this.matrixTiles = [];

        for (let r = 0; r < size; r++) {
          const rowTiles: Phaser.GameObjects.Rectangle[] = [];
          for (let c = 0; c < size; c++) {
            const x = startX + c * (tileSize + gap);
            const y = startY + r * (tileSize + gap);
            const rect = this.add
              .rectangle(x, y, tileSize, tileSize, this.matrixGrid[r][c] ? 0x16c7df : 0x8055f7)
              .setStrokeStyle(2, 0xffffff, 0.25)
              .setInteractive({ useHandCursor: true });

            rect.on('pointerdown', () => {
              if (this.over || pausedRef.current) return;
              this.flipMatrixAt(r, c, true);
            });
            rowTiles.push(rect);
          }
          this.matrixTiles.push(rowTiles);
        }

        this.refreshMatrixColors();
      }

      private flipMatrixAt(r: number, c: number, playerAction: boolean) {
        const size = 5;
        const dirs = [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
            this.matrixGrid[nr][nc] = !this.matrixGrid[nr][nc];
          }
        }
        if (!playerAction) return;

        this.matrixMoves += 1;
        gameAudio.playMove();
        this.refreshMatrixColors();

        const solved = this.matrixGrid.every((row) => row.every(Boolean));
        if (solved) {
          const levelPoints = Math.max(150, 500 * this.level - this.matrixMoves * 12);
          this.score += levelPoints;
          this.level += 1;
          gameAudio.playWin();
          this.syncHud();
          this.time.delayedCall(450, () => this.setupPrismMatrix());
        }
      }

      private refreshMatrixColors() {
        for (let r = 0; r < this.matrixTiles.length; r++) {
          for (let c = 0; c < this.matrixTiles[r].length; c++) {
            const active = this.matrixGrid[r][c];
            this.matrixTiles[r][c].setFillStyle(active ? 0x16c7df : 0x202b42);
            this.matrixTiles[r][c].setStrokeStyle(2, active ? 0xffffff : 0x8055f7, active ? 0.7 : 0.75);
          }
        }
        this.infoText?.setText(
          `PRISM MATRIX · Turn all 25 tiles Electric Cyan · Moves: ${this.matrixMoves}`
        );
      }

      update(time: number, delta: number) {
        if (this.over) return;

        if (pausedRef.current) {
          this.physics.world.pause();
          return;
        }
        if (this.physics.world.isPaused) {
          this.physics.world.resume();
        }

        const dt = delta / 1000;
        for (const s of this.bgStars) {
          s.y += s.speed * dt;
          if (s.y > H) {
            s.y = 0;
            s.x = Math.random() * W;
          }
          s.shape.setPosition(s.x, s.y);
        }

        const t = touchRef.current;
        const left = Boolean(this.cursors?.left.isDown || this.wasd.A?.isDown || t.left);
        const right = Boolean(this.cursors?.right.isDown || this.wasd.D?.isDown || t.right);
        const up = Boolean(this.cursors?.up.isDown || this.wasd.W?.isDown || t.up);
        const down = Boolean(this.cursors?.down.isDown || this.wasd.S?.isDown || t.down);
        const fire = Boolean(this.wasd.SPACE?.isDown || t.fire || (mode === 'phaser_starblaster' && autoFireRef.current));

        if (mode === 'phaser_starblaster' && this.player) {
          const speed = 320;
          this.player.setVelocity(
            (right ? 1 : 0) * speed - (left ? 1 : 0) * speed,
            (down ? 1 : 0) * speed - (up ? 1 : 0) * speed
          );

          if (fire && time - this.lastFireAt > 195 && this.bullets) {
            this.lastFireAt = time;
            const b1 = this.bullets.create(this.player.x - 10, this.player.y - 20, 'bolt') as Phaser.Physics.Arcade.Sprite;
            const b2 = this.bullets.create(this.player.x + 10, this.player.y - 20, 'bolt') as Phaser.Physics.Arcade.Sprite;
            b1.setVelocityY(-540);
            b2.setVelocityY(-540);
            gameAudio.playShoot();
          }

          const spawnInterval = Math.max(360, 1050 - this.level * 110);
          if (time - this.lastSpawnAt > spawnInterval && this.enemies) {
            this.lastSpawnAt = time;
            const ex = 40 + Math.random() * (W - 80);
            const d = this.enemies.create(ex, -20, 'drone') as Phaser.Physics.Arcade.Sprite;
            d.setVelocity((Math.random() - 0.5) * 90, 125 + this.level * 28);
          }

          for (const obj of [...(this.bullets?.getChildren() || [])]) {
            const sp = obj as Phaser.Physics.Arcade.Sprite;
            if (sp.y < -30) sp.destroy();
          }
          for (const obj of [...(this.enemies?.getChildren() || [])]) {
            const sp = obj as Phaser.Physics.Arcade.Sprite;
            if (sp.y > H + 30) sp.destroy();
          }
        } else if (mode === 'phaser_vault' && this.player) {
          const speed = 260;
          this.player.setVelocity(
            (right ? 1 : 0) * speed - (left ? 1 : 0) * speed,
            (down ? 1 : 0) * speed - (up ? 1 : 0) * speed
          );
          this.infoText?.setText(
            `ASTRA VAULT DASH · Keys ${this.keysCollected}/${this.keysTotal} · ${
              this.keysCollected >= this.keysTotal ? 'PORTAL UNLOCKED!' : 'Find yellow data keys'
            }`
          );
        } else if (mode === 'phaser_kids_hop' && this.player) {
          const onGround = this.player.body?.blocked.down ?? false;
          if ((up || this.wasd.SPACE?.isDown || t.jump) && onGround) {
            this.player.setVelocityY(-540);
            gameAudio.playJump();
          }

          const gapMs = Math.max(1150, 2100 - this.level * 140);
          if (time - this.lastSpawnAt > gapMs) {
            this.lastSpawnAt = time;
            const speedX = -(220 + this.level * 25);
            if (Math.random() < 0.6 && this.obstacles) {
              const p = this.obstacles.create(W + 30, H - 68, 'pillow') as Phaser.Physics.Arcade.Sprite;
              p.setVelocityX(speedX);
            }
            if (this.pickups) {
              const starY = H - (125 + Math.random() * 90);
              const st = this.pickups.create(W + 40, starY, 'core') as Phaser.Physics.Arcade.Sprite;
              st.setVelocityX(speedX);
            }
          }

          for (const obj of [...(this.obstacles?.getChildren() || [])]) {
            const sp = obj as Phaser.Physics.Arcade.Sprite;
            if (sp.x < -50) {
              this.score += 15;
              this.syncHud();
              sp.destroy();
            }
          }
          for (const obj of [...(this.pickups?.getChildren() || [])]) {
            const sp = obj as Phaser.Physics.Arcade.Sprite;
            if (sp.x < -50) sp.destroy();
          }
        } else if (mode === 'edu_math' && this.mathMeteor) {
          this.mathMeteor.y += this.mathMeteorSpeed * dt;
          if (this.mathMeteor.y >= H - 60) {
            this.lives -= 1;
            gameAudio.playHit();
            this.syncHud();
            if (this.lives <= 0) {
              this.triggerGameOver();
            } else {
              this.spawnNextMathMeteor();
            }
          }
        }
      }
    }

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      width: W,
      height: H,
      parent: parentEl,
      backgroundColor: '#0D1326',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      physics: {
        default: 'arcade',
        arcade: {
          gravity: { x: 0, y: 0 },
          debug: false,
        },
      },
      scene: [M2MPhaserScene],
    });

    gameRef.current = game;

    return () => {
      mathAnswerHandlerRef.current = null;
      game.destroy(true);
      gameRef.current = null;
    };
  }, [mode, runSeed]);

  // Keyboard shortcuts 1-4 for Edu Math Lab
  useEffect(() => {
    if (mode !== 'edu_math') return;
    const onKey = (e: KeyboardEvent) => {
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx >= 0 && mathChoices[idx] !== undefined) {
        mathAnswerHandlerRef.current?.(mathChoices[idx]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, mathChoices]);

  const bindHold = (key: keyof TouchInputState) => ({
    onPointerDown: () => {
      touchRef.current[key] = true;
    },
    onPointerUp: () => {
      touchRef.current[key] = false;
    },
    onPointerLeave: () => {
      touchRef.current[key] = false;
    },
    onPointerCancel: () => {
      touchRef.current[key] = false;
    },
  });

  return (
    <div className="space-y-3">
      {/* Live Arcade HUD Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#101629] border border-white/12 text-white">
        <div className="flex items-center gap-4 text-xs sm:text-sm font-mono tabular-nums">
          <span>
            SCORE: <strong className="text-[#16C7DF]">{hudScore.toLocaleString()}</strong>
          </span>
          <span>
            LVL: <strong className="text-[#8055F7]">{hudLevel}</strong>
          </span>
          {mode !== 'puzzle_matrix' && (
            <span>
              SHIELD: <strong className="text-emerald-400">{'♥'.repeat(Math.max(0, hudLives))}</strong>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {mode === 'phaser_starblaster' && (
            <button
              type="button"
              onClick={() => setAutoFire((v) => !v)}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                autoFire
                  ? 'border-[#16C7DF]/50 bg-[#16C7DF]/15 text-[#7CE8F7]'
                  : 'border-white/15 bg-[#172038] text-[#A4ADC2]'
              }`}
            >
              Auto-Fire: {autoFire ? 'ON' : 'OFF'}
            </button>
          )}
          {mode === 'puzzle_matrix' && hudScore > 0 && !gameEnded && (
            <button
              type="button"
              onClick={() => {
                setGameEnded(true);
                onGameOverRef.current(hudScore, hudLevel);
              }}
              className="min-h-[36px] px-3 py-1 rounded-lg bg-[#16C7DF] text-[#101629] text-xs font-bold"
            >
              Submit Score
            </button>
          )}
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="min-h-[36px] min-w-[36px] px-2.5 py-1 rounded-lg border border-white/15 bg-[#172038] hover:bg-[#202B42] text-xs font-semibold inline-flex items-center gap-1"
          >
            {paused ? <Play className="w-3.5 h-3.5 text-[#16C7DF]" /> : <Pause className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{paused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute game audio' : 'Mute game audio'}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-white/15 bg-[#172038] hover:bg-[#202B42]"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-[#16C7DF]" />}
          </button>
          <button
            type="button"
            onClick={() => setRunSeed((s) => s + 1)}
            className="min-h-[36px] px-2.5 py-1 rounded-lg border border-white/15 bg-[#172038] hover:bg-[#202B42] text-xs font-semibold inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Restart</span>
          </button>
        </div>
      </div>

      {/* Phaser Canvas Mount */}
      <div className="relative rounded-2xl overflow-hidden border border-[#16C7DF]/30 bg-[#0D1326] shadow-2xl">
        <div
          ref={containerRef}
          className="w-full aspect-[5/3] max-h-[520px] flex items-center justify-center touch-none select-none"
        />

        {paused && !gameEnded && (
          <div className="absolute inset-0 bg-[#101629]/85 flex flex-col items-center justify-center gap-3 text-white">
            <p className="font-display text-xl font-bold">Game Paused</p>
            <button
              type="button"
              onClick={() => setPaused(false)}
              className="min-h-[44px] px-6 py-2 rounded-xl m2m-gradient-primary text-white text-sm font-bold"
            >
              Resume Play
            </button>
          </div>
        )}

        {gameEnded && (
          <div className="absolute inset-0 bg-[#101629]/90 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
            <p className="text-xs font-bold uppercase tracking-widest text-[#16C7DF]">Session Complete</p>
            <h3 className="font-display text-2xl sm:text-3xl font-extrabold">
              Final Score: {hudScore.toLocaleString()}
            </h3>
            <p className="text-xs sm:text-sm text-[#A4ADC2]">
              Reached Level {hudLevel} · Score submitted to M2M verified ranking check
            </p>
            <button
              type="button"
              onClick={() => setRunSeed((s) => s + 1)}
              className="mt-2 min-h-[44px] px-6 py-2.5 rounded-xl m2m-gradient-primary text-white text-sm font-bold inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Play Again</span>
            </button>
          </div>
        )}
      </div>

      {/* Mode-specific Touch / Accessible Controls */}
      {mode === 'edu_math' && mathChoices.length > 0 && (
        <div className="p-3 rounded-xl bg-[#101629] border border-[#16C7DF]/30 space-y-2">
          <p className="text-xs text-center text-[#A4ADC2]">
            Solve <strong className="text-white font-mono">{mathPrompt}</strong> (Keys 1–4 or tap):
          </p>
          <div className="grid grid-cols-4 gap-2">
            {mathChoices.map((choice, idx) => (
              <button
                key={`${mathPrompt}-${idx}-${choice}`}
                type="button"
                onClick={() => mathAnswerHandlerRef.current?.(choice)}
                className="min-h-[48px] rounded-xl bg-[#172038] hover:bg-[#8055F7] border border-[#16C7DF]/35 text-white font-mono text-base font-bold transition-colors active:scale-95"
              >
                {choice}
              </button>
            ))}
          </div>
        </div>
      )}

      {(mode === 'phaser_starblaster' || mode === 'phaser_vault') && (
        <div className="flex items-center justify-between gap-3 px-2 select-none">
          <div className="grid grid-cols-3 gap-1.5 w-[156px]">
            <div />
            <button
              type="button"
              aria-label="Move Up"
              {...bindHold('up')}
              className="min-h-[46px] min-w-[46px] rounded-xl bg-[#172038] border border-white/15 text-white flex items-center justify-center active:bg-[#8055F7]"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
            <div />
            <button
              type="button"
              aria-label="Move Left"
              {...bindHold('left')}
              className="min-h-[46px] min-w-[46px] rounded-xl bg-[#172038] border border-white/15 text-white flex items-center justify-center active:bg-[#8055F7]"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Move Down"
              {...bindHold('down')}
              className="min-h-[46px] min-w-[46px] rounded-xl bg-[#172038] border border-white/15 text-white flex items-center justify-center active:bg-[#8055F7]"
            >
              <ArrowDown className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Move Right"
              {...bindHold('right')}
              className="min-h-[46px] min-w-[46px] rounded-xl bg-[#172038] border border-white/15 text-white flex items-center justify-center active:bg-[#8055F7]"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>

          {mode === 'phaser_starblaster' && (
            <button
              type="button"
              {...bindHold('fire')}
              className="min-h-[60px] px-6 rounded-2xl m2m-gradient-primary text-white font-bold text-sm inline-flex items-center gap-2 active:scale-95 shadow-lg"
            >
              <Crosshair className="w-5 h-5" />
              <span>FIRE PLASMA</span>
            </button>
          )}
        </div>
      )}

      {mode === 'phaser_kids_hop' && (
        <div className="flex justify-center">
          <button
            type="button"
            {...bindHold('jump')}
            className="w-full max-w-xs min-h-[52px] rounded-2xl m2m-gradient-primary text-white font-bold text-base active:scale-95"
          >
            TAP TO HOP!
          </button>
        </div>
      )}
    </div>
  );
}
