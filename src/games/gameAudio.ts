class GameAudioEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        this.ctx = new Ctor();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume = 0.08,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + durationSec);
      }
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore WebAudio transient errors
    }
  }

  playShoot() {
    this.tone(720, 0.09, 'sawtooth', 0.05, 220);
  }

  playHit() {
    this.tone(170, 0.16, 'square', 0.08, 65);
  }

  playPickup() {
    this.tone(540, 0.08, 'sine', 0.07, 980);
  }

  playJump() {
    this.tone(290, 0.12, 'triangle', 0.07, 620);
  }

  playMove() {
    this.tone(420, 0.06, 'sine', 0.04, 510);
  }

  playWin() {
    this.tone(523, 0.1, 'triangle', 0.07, 659);
    setTimeout(() => this.tone(784, 0.18, 'triangle', 0.07, 1046), 95);
  }

  playFail() {
    this.tone(240, 0.25, 'sawtooth', 0.08, 90);
  }
}

export const gameAudio = new GameAudioEngine();
