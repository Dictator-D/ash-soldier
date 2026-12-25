// Mobile-reliable procedural Web Audio engine routed through DynamicsCompressorNode
// Features capture-phase unlock, chapter ambient beds, adaptive Zone 3/Boss tension pulse,
// surface-aware footsteps & shell clinks, magazine drops, radio squelch static, and loud balanced gains.

import type { SurfaceMaterial } from '../types/game';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private ambientSrc: AudioBufferSourceNode | null = null;
  private ambientGain: GainNode | null = null;
  private tensionTimer: number | null = null;
  private tensionLevel: 0 | 1 | 2 = 0;
  private tensionStep = 0;
  private activeChapter = 1;
  private unlockBound = false;

  public enabled = true;
  public volume = 0.85;
  public paused = false;
  private lastStepTime = 0;

  public getState(): string {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public installUnlockListeners(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const handler = () => {
      this.unlock();
      if (this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', handler, true);
        window.removeEventListener('touchstart', handler, true);
        window.removeEventListener('keydown', handler, true);
      }
    };
    window.addEventListener('pointerdown', handler, { capture: true, passive: true });
    window.addEventListener('touchstart', handler, { capture: true, passive: true });
    window.addEventListener('keydown', handler, { capture: true, passive: true });
  }

  public unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0;
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
      this.createNoiseBuffer();
      this.startAmbient(this.activeChapter);
      this.ensureTensionLoop();
    }
    if (this.masterGain) {
      this.masterGain.gain.value = this.enabled && !this.paused ? this.volume : 0;
    }
    if (this.ctx.state === 'suspended' && !this.paused) {
      void this.ctx.resume().catch(() => {});
    }
  }

  public syncVolume(): void {
    if (!this.masterGain || !this.ctx) return;
    const target = this.enabled && !this.paused ? this.volume : 0;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncVolume();
    if (!this.ctx) return;
    if (paused && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    } else if (!paused && this.enabled && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public startAmbient(chapterId: number): void {
    this.activeChapter = chapterId;
    if (!this.ctx || !this.noiseBuf || !this.masterGain) return;
    this.stopAmbient();
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;

    const flt = this.ctx.createBiquadFilter();
    flt.type = chapterId === 4 ? 'lowpass' : 'bandpass';
    flt.frequency.value = chapterId === 1 ? 340 : chapterId === 2 ? 520 : chapterId === 3 ? 680 : 120;
    flt.Q.value = chapterId === 4 ? 1.5 : 1.1;

    const g = this.ctx.createGain();
    g.gain.value = chapterId === 3 ? 0.095 : 0.068;

    src.connect(flt);
    flt.connect(g);
    g.connect(this.masterGain);
    src.start();
    this.ambientSrc = src;
    this.ambientGain = g;
  }

  public stopAmbient(): void {
    if (this.ambientSrc) {
      try {
        this.ambientSrc.stop();
        this.ambientSrc.disconnect();
      } catch {
        // ignore already stopped
      }
      this.ambientSrc = null;
    }
    this.ambientGain = null;
  }

  public setTension(level: 0 | 1 | 2): void {
    this.tensionLevel = level;
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(level === 2 ? 0.085 : 0.065, this.ctx.currentTime, 0.25);
    }
  }

  private ensureTensionLoop(): void {
    if (this.tensionTimer !== null || typeof window === 'undefined') return;
    this.tensionTimer = window.setInterval(() => {
      if (!this.canPlay() || !this.ctx || !this.masterGain || this.tensionLevel === 0) return;
      const t = this.ctx.currentTime;
      const isBoss = this.tensionLevel === 2;
      const beat = this.tensionStep % 8;
      this.tensionStep++;
      // Subtle low tactical drum pulse
      if (beat === 0 || (isBoss && (beat === 3 || beat === 4 || beat === 6))) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(isBoss ? 86 : 68, t);
        osc.frequency.exponentialRampToValueAtTime(34, t + 0.19);
        g.gain.setValueAtTime(isBoss ? 0.22 : 0.11, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.24);
      }
      if (isBoss && beat % 2 === 1 && this.noiseBuf) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'highpass';
        flt.frequency.value = 3200;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.032, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        src.connect(flt);
        flt.connect(g);
        g.connect(this.masterGain);
        src.start(t);
        src.stop(t + 0.06);
      }
    }, 240);
  }

  public dispose(): void {
    this.stopAmbient();
    if (this.tensionTimer !== null) {
      window.clearInterval(this.tensionTimer);
      this.tensionTimer = null;
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 2.0;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = buf;
  }

  private canPlay(): boolean {
    return this.enabled && !this.paused && !!this.ctx && !!this.masterGain && this.ctx.state === 'running' && this.volume > 0.01;
  }

  public playShot(caliber: '5.56' | '7.62' | '12g' | 'rocket' | 'enemy' | 'cannon'): void {
    if (!this.canPlay() || !this.ctx || !this.noiseBuf || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const gOut = this.ctx.createGain();
    gOut.gain.value =
      caliber === 'enemy' ? 0.36 : caliber === 'cannon' ? 0.85 : caliber === 'rocket' ? 0.72 : caliber === '12g' ? 0.76 : 0.48;
    gOut.connect(this.masterGain);

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = caliber === 'rocket' ? 'sawtooth' : 'triangle';
    if (caliber === 'cannon') {
      osc.frequency.setValueAtTime(125, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.30);
      og.gain.setValueAtTime(0.95, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    } else if (caliber === 'rocket') {
      osc.frequency.setValueAtTime(195, t);
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.34);
      og.gain.setValueAtTime(0.65, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.37);
    } else if (caliber === '12g') {
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(40, t + 0.17);
      og.gain.setValueAtTime(0.92, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    } else if (caliber === '7.62') {
      osc.frequency.setValueAtTime(225, t);
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.085);
      og.gain.setValueAtTime(0.68, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    } else {
      osc.frequency.setValueAtTime(caliber === 'enemy' ? 195 : 280, t);
      osc.frequency.exponentialRampToValueAtTime(70, t + 0.068);
      og.gain.setValueAtTime(0.54, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    }
    osc.connect(og);
    og.connect(gOut);
    osc.start(t);
    osc.stop(t + 0.38);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = caliber === 'rocket' ? 'bandpass' : 'lowpass';
    flt.frequency.setValueAtTime(
      caliber === 'cannon' ? 760 : caliber === '12g' ? 2100 : caliber === 'rocket' ? 1050 : caliber === 'enemy' ? 1950 : 3200,
      t,
    );
    flt.frequency.exponentialRampToValueAtTime(260, t + (caliber === 'cannon' ? 0.40 : caliber === 'rocket' ? 0.42 : 0.12));
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(caliber === 'rocket' ? 0.72 : 0.92, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + (caliber === 'cannon' ? 0.44 : caliber === 'rocket' ? 0.45 : caliber === '12g' ? 0.23 : 0.12));
    src.connect(flt);
    flt.connect(ng);
    ng.connect(gOut);
    src.start(t);
    src.stop(t + 0.48);
  }

  public playExplosion(scale = 1.0): void {
    if (!this.canPlay() || !this.ctx || !this.noiseBuf || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const gOut = this.ctx.createGain();
    gOut.gain.value = Math.min(1.0, 0.72 * scale);
    gOut.connect(this.masterGain);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1020, t);
    flt.frequency.exponentialRampToValueAtTime(85, t + 0.65 * scale);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(1.0, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.75 * scale);
    src.connect(flt);
    flt.connect(ng);
    ng.connect(gOut);
    src.start(t);
    src.stop(t + 0.80 * scale);

    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, t);
    sub.frequency.exponentialRampToValueAtTime(22, t + 0.48 * scale);
    sg.gain.setValueAtTime(1.0, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.56 * scale);
    sub.connect(sg);
    sg.connect(gOut);
    sub.start(t);
    sub.stop(t + 0.58 * scale);
  }

  public playImpact(material: 'metal' | 'dirt' | 'flesh'): void {
    if (!this.canPlay() || !this.ctx || !this.noiseBuf || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(material === 'metal' ? 0.28 : 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    g.connect(this.masterGain);

    if (material === 'metal') {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1850 + Math.random() * 580, t);
      osc.frequency.exponentialRampToValueAtTime(620, t + 0.08);
      osc.connect(g);
      osc.start(t);
      osc.stop(t + 0.085);
    } else {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = material === 'flesh' ? 620 : 1200;
      src.connect(flt);
      flt.connect(g);
      src.start(t);
      src.stop(t + 0.085);
    }
  }

  public playShellBounce(surface: SurfaceMaterial = 'dirt'): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = surface === 'steel' ? 'triangle' : 'sine';
    const base = surface === 'steel' ? 5400 : surface === 'basalt' ? 4600 : surface === 'tarmac' ? 4200 : 3400;
    osc.frequency.setValueAtTime(base + Math.random() * 1100, t);
    osc.frequency.exponentialRampToValueAtTime(base * 0.62, t + 0.038);
    g.gain.setValueAtTime(surface === 'steel' ? 0.09 : 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.048);
  }

  public playMagDrop(surface: SurfaceMaterial = 'dirt'): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(surface === 'steel' ? 980 : 520, t);
    osc.frequency.exponentialRampToValueAtTime(surface === 'steel' ? 320 : 180, t + 0.06);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  public playGrenadeBounce(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.055);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  public playGrenadeBeep(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1980, t);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  public playReload(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    for (const [dt, f] of [[0, 440], [0.16, 720]]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, t + dt);
      osc.frequency.exponentialRampToValueAtTime(f * 0.52, t + dt + 0.045);
      g.gain.setValueAtTime(0.15, t + dt);
      g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.05);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + dt);
      osc.stop(t + dt + 0.055);
    }
  }

  public playPickup(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.setValueAtTime(760, t + 0.075);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  public playGoCue(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    for (const [dt, f] of [[0, 580], [0.10, 860]]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + dt);
      g.gain.setValueAtTime(0.18, t + dt);
      g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.14);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + dt);
      osc.stop(t + dt + 0.15);
    }
  }

  public playFootstep(surface: SurfaceMaterial = 'dirt'): void {
    if (!this.canPlay() || !this.ctx || !this.noiseBuf || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastStepTime < 0.20) return;
    this.lastStepTime = now;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = surface === 'steel' ? 'bandpass' : 'lowpass';
    flt.frequency.value =
      surface === 'steel' ? 920 : surface === 'basalt' ? 520 : surface === 'tarmac' ? 440 : 320 + Math.random() * 120;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(surface === 'steel' ? 0.14 : 0.095, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.075);
  }

  public playRadioCue(): void {
    if (!this.canPlay() || !this.ctx || !this.noiseBuf || !this.masterGain) return;
    const t = this.ctx.currentTime;
    // Realistic brief radio squelch static burst + dual tone beep
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 2100;
    flt.Q.value = 3.2;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.11, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(flt);
    flt.connect(sg);
    sg.connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.1);

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1240, t + 0.02);
    osc.frequency.setValueAtTime(1540, t + 0.065);
    g.gain.setValueAtTime(0.14, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t + 0.02);
    osc.stop(t + 0.14);
  }

  public playBossWarning(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const st = t + i * 0.28;
      osc.frequency.setValueAtTime(260, st);
      osc.frequency.linearRampToValueAtTime(195, st + 0.22);
      g.gain.setValueAtTime(0.24, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.26);
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 680;
      osc.connect(flt);
      flt.connect(g);
      g.connect(this.masterGain);
      osc.start(st);
      osc.stop(st + 0.28);
    }
  }
}
