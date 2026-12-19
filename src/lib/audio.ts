/**
 * Sesli Kanallar Giriş/Çıkış Bildirim Sistemi (Web Audio API)
 * Dışarıdan dosya gerektirmez, sesi tarayıcıda sentezler.
 */

class AudioSystem {
  private ctx: AudioContext | null = null;

  private init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext
        || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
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

  // Mikrofon kapatıldığında (Düşük, kısa ton)
  playMute() {
    this.beep(400, 'sine', 0.08, 0.1);
    setTimeout(() => this.beep(350, 'sine', 0.12, 0.1), 30);
  }

  // Mikrofon açıldığında (Yüksek, kısa ton)
  playUnmute() {
    this.beep(450, 'sine', 0.08, 0.1);
    setTimeout(() => this.beep(550, 'sine', 0.1, 0.1), 30);
  }

  // Ses kapatıldığında / Sağırlaştırıldığında (İkili düşen ton)
  playDeafen() {
    this.beep(350, 'sine', 0.1, 0.08);
    setTimeout(() => this.beep(300, 'sine', 0.12, 0.08), 80);
  }

  // Ses açıldığında (İkili yükselen ton)
  playUndeafen() {
    this.beep(500, 'sine', 0.1, 0.08);
    setTimeout(() => this.beep(600, 'sine', 0.12, 0.08), 80);
  }

  // Af talebi / Önemli Moderasyon Bildirimi (Çan tonu)
  playNotification() {
    this.beep(587.33, 'sine', 0.1, 0.12); // D5
    setTimeout(() => this.beep(880, 'sine', 0.25, 0.12), 120); // A5
  }
}

export const audioSystem = new AudioSystem();
export const playJoinSound = () => audioSystem.playJoin();
export const playLeaveSound = () => audioSystem.playLeave();
export const playMuteSound = () => audioSystem.playMute();
export const playUnmuteSound = () => audioSystem.playUnmute();
export const playDeafenSound = () => audioSystem.playDeafen();
export const playUndeafenSound = () => audioSystem.playUndeafen();
export const playNotificationSound = () => audioSystem.playNotification();
