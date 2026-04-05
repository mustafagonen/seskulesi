/**
 * Sesli Kanallar Giriş/Çıkış Bildirim Sistemi (Web Audio API)
 * Dışarıdan dosya gerektirmez, sesi tarayıcıda sentezler.
 */

class AudioSystem {
  private ctx: AudioContext | null = null;

  private init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume();
    }
  }

  private beep(freq: number, type: OscillatorType, duration: number, volume: number) {
    this.init();
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  // Odaya birisi girdiğinde (Yumuşak yükselen ton)
  playJoin() {
    this.beep(440, 'sine', 0.1, 0.1);
    setTimeout(() => this.beep(554.37, 'sine', 0.2, 0.1), 100);
  }

  // Odayı birisi terk ettiğinde (Düşen ton)
  playLeave() {
    this.beep(554.37, 'sine', 0.1, 0.08);
    setTimeout(() => this.beep(440, 'sine', 0.2, 0.08), 100);
  }
}

export const audioSystem = new AudioSystem();
export const playJoinSound = () => audioSystem.playJoin();
export const playLeaveSound = () => audioSystem.playLeave();
