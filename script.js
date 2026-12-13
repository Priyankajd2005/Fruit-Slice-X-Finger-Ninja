/* ==========================================================================
   FRUIT SLICE – ULTIMATE EDITION
   Complete Arcade Game Engine (Canvas 2D, Web Audio API, LocalStorage)
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     1. STORAGE MANAGER (LocalStorage High Scores & Settings)
  ------------------------------------------------------------------------ */
  const STORAGE_KEY = 'fruit_slice_ultimate_v1';

  const createDefaultData = () => ({
    settings: {
      sfxEnabled: true,
      musicEnabled: true
    },
    modes: {
      classic: { bestScore: 0, bestCombo: 0, gamesPlayed: 0, totalSliced: 0, runs: [] },
      time: { bestScore: 0, bestCombo: 0, gamesPlayed: 0, totalSliced: 0, runs: [] },
      zen: { bestScore: 0, bestCombo: 0, gamesPlayed: 0, totalSliced: 0, runs: [] }
    }
  });

  const StorageManager = {
    data: createDefaultData(),

    load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        const defaults = createDefaultData();
        this.data = {
          settings: { ...defaults.settings, ...(parsed.settings || {}) },
          modes: {
            classic: { ...defaults.modes.classic, ...(parsed.modes?.classic || {}) },
            time: { ...defaults.modes.time, ...(parsed.modes?.time || {}) },
            zen: { ...defaults.modes.zen, ...(parsed.modes?.zen || {}) }
          }
        };
      } catch (err) {
        console.warn('LocalStorage unavailable, using in-memory scores.', err);
        this.data = createDefaultData();
      }
    },

    save() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      } catch (err) {
        console.warn('Could not save to LocalStorage.', err);
      }
    },

    recordRun(mode, stats) {
      const m = this.data.modes[mode];
      if (!m) return { isNewRecord: false, bestScore: 0 };

      const isNewRecord = stats.score > m.bestScore && stats.score > 0;
      if (stats.score > m.bestScore) m.bestScore = stats.score;
      if (stats.bestCombo > m.bestCombo) m.bestCombo = stats.bestCombo;
      m.gamesPlayed += 1;
      m.totalSliced += stats.sliced;

      const entry = {
        score: stats.score,
        sliced: stats.sliced,
        bestCombo: stats.bestCombo,
        crits: stats.crits,
        date: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
      };

      m.runs = Array.isArray(m.runs) ? m.runs : [];
      m.runs.push(entry);
      m.runs.sort((a, b) => b.score - a.score);
      m.runs = m.runs.slice(0, 10);

      this.save();
      return { isNewRecord, bestScore: m.bestScore };
    },

    resetScores() {
      const preservedSettings = { ...this.data.settings };
      this.data = createDefaultData();
      this.data.settings = preservedSettings;
      this.save();
    }
  };

  /* ------------------------------------------------------------------------
     2. WEB AUDIO SOUND & PROCEDURAL MUSIC ENGINE
  ------------------------------------------------------------------------ */
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.musicGain = null;
      this.noiseBuffer = null;

      this.sfxEnabled = true;
      this.musicEnabled = true;
      this.musicTimer = null;
      this.musicStep = 0;
      this.musicMode = 'menu'; // 'menu' | 'classic' | 'time' | 'zen'
      this.lastWhooshAt = 0;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.85;
        this.masterGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxEnabled ? 0.9 : 0;
        this.sfxGain.connect(this.masterGain);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicEnabled ? 0.24 : 0;
        this.musicGain.connect(this.masterGain);

        this.noiseBuffer = this._createNoiseBuffer();
      }

      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      if (this.musicEnabled && !this.musicTimer) {
        this.startMusic();
      }
    }

    _createNoiseBuffer() {
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 1.2;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    setSfxEnabled(enabled) {
      this.sfxEnabled = enabled;
      if (this.sfxGain && this.ctx) {
        this.sfxGain.gain.setTargetAtTime(enabled ? 0.9 : 0, this.ctx.currentTime, 0.02);
      }
    }

    setMusicEnabled(enabled) {
      this.musicEnabled = enabled;
      if (this.musicGain && this.ctx) {
        this.musicGain.gain.setTargetAtTime(enabled ? 0.24 : 0, this.ctx.currentTime, 0.08);
      }
      if (enabled && this.ctx && !this.musicTimer) {
        this.startMusic();
      } else if (!enabled && this.musicTimer) {
        this.stopMusic();
      }
    }

    setMusicMode(mode) {
      this.musicMode = mode;
    }

    startMusic() {
      if (!this.ctx || !this.musicEnabled || this.musicTimer) return;
      const bassNotes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83]; // A2 groove
      const leadNotes = [440, 523.25, 659.25, 587.33, 440, 659.25, 783.99, 659.25];
      const zenNotes = [329.63, 392.0, 440.0, 523.25, 587.33, 523.25, 440.0, 392.0];

      this.musicTimer = window.setInterval(() => {
        if (!this.ctx || this.ctx.state !== 'running' || !this.musicEnabled) return;
        const now = this.ctx.currentTime;
        const step = this.musicStep % 16;
        const isZen = this.musicMode === 'zen';

        if (!isZen) {
          // Punchy arcade synth bass on 8th notes
          if (step % 2 === 0) {
            const bassFreq = bassNotes[(step / 2) % bassNotes.length];
            const osc = this.ctx.createOscillator();
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(bassFreq, now);
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(380, now);
            filter.frequency.exponentialRampToValueAtTime(140, now + 0.18);
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(0.22, now + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.musicGain);
            osc.start(now);
            osc.stop(now + 0.24);
          }

          // Neon synth arpeggio pluck
          if (step % 2 === 1 || this.musicMode === 'time') {
            const note = leadNotes[(step + Math.floor(this.musicStep / 16)) % leadNotes.length];
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(note, now);
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(this.musicMode === 'menu' ? 0.07 : 0.1, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
            osc.connect(gain);
            gain.connect(this.musicGain);
            osc.start(now);
            osc.stop(now + 0.18);
          }
        } else if (step % 4 === 0) {
          // Gentle ambient zen chime
          const note = zenNotes[(step / 4 + Math.floor(this.musicStep / 16)) % zenNotes.length];
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(note, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.14, now + 0.06);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
          osc.connect(gain);
          gain.connect(this.musicGain);
          osc.start(now);
          osc.stop(now + 0.9);
        }

        this.musicStep += 1;
      }, 210);
    }

    stopMusic() {
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }

    playClick() {
      if (!this.sfxEnabled) return;
      this.init();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.055);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.07);
    }

    playWhoosh() {
      if (!this.sfxEnabled || !this.ctx || !this.noiseBuffer) return;
      const nowMs = performance.now();
      if (nowMs - this.lastWhooshAt < 130) return;
      this.lastWhooshAt = nowMs;

      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.8;
      filter.frequency.setValueAtTime(750, now);
      filter.frequency.exponentialRampToValueAtTime(2200, now + 0.09);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.12);
    }

    playSlice(pitchFactor = 1) {
      if (!this.sfxEnabled) return;
      this.init();
      if (!this.ctx || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;

      // 1. Crisp blade cut sweep
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(580 * pitchFactor, now);
      osc.frequency.exponentialRampToValueAtTime(190 * pitchFactor, now + 0.11);
      oscGain.gain.setValueAtTime(0.24, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(oscGain);
      oscGain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.13);

      // 2. Juicy wet splatter burst
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.1;
      filter.frequency.setValueAtTime(1600 * pitchFactor, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + 0.14);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.22, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.16);
    }

    playCritical() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const freqs = [880, 1318.5, 1760];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + idx * 0.025);
        gain.gain.setValueAtTime(0.18, now + idx * 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35 + idx * 0.03);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now + idx * 0.025);
        osc.stop(now + 0.4 + idx * 0.03);
      });
    }

    playCombo(count) {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const base = 440 * Math.pow(1.06, Math.min(count - 3, 8));
      const intervals = [1, 1.25, 1.5, 2];
      intervals.forEach((mult, idx) => {
        const t = now + idx * 0.045;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(base * mult, t);
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.25);
      });
    }

    playBombSpawn() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.linearRampToValueAtTime(115, now + 0.16);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    playExplosion() {
      if (!this.sfxEnabled) return;
      this.init();
      if (!this.ctx || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;

      // Sub boom
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(135, now);
      sub.frequency.exponentialRampToValueAtTime(28, now + 0.55);
      subGain.gain.setValueAtTime(0.55, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      sub.connect(subGain);
      subGain.connect(this.sfxGain);
      sub.start(now);
      sub.stop(now + 0.62);

      // Blast noise
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.65);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.45, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.7);
    }

    playLifeLost() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.linearRampToValueAtTime(130, now + 0.25);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.3);
    }

    playTick() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, now);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.06);
    }

    playGameOver(isNewRecord) {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = isNewRecord ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 311.13, 261.63];
      notes.forEach((freq, i) => {
        const t = now + i * 0.11;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = isNewRecord ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    }
  }

  /* ------------------------------------------------------------------------
     3. FRUIT CATALOG & PROCEDURAL HIGH-DPI VECTOR RENDERER
  ------------------------------------------------------------------------ */
  const FRUITS = [
    {
      id: 'watermelon',
      name: 'Watermelon',
      radius: 44,
      points: 1,
      weight: 1.0,
      rind: '#15803d',
      innerRind: '#bbf7d0',
      flesh: '#ff2e63',
      juice: '#ff2e63',
      seedColor: '#111827'
    },
    {
      id: 'orange',
      name: 'Orange',
      radius: 35,
      points: 1,
      weight: 0.95,
      rind: '#f97316',
      innerRind: '#fed7aa',
      flesh: '#fb923c',
      juice: '#ff9f1c',
      seedColor: '#fff7ed'
    },
    {
      id: 'apple',
      name: 'Apple',
      radius: 34,
      points: 1,
      weight: 0.95,
      rind: '#dc2626',
      innerRind: '#fecaca',
      flesh: '#fef3c7',
      juice: '#ff4d6d',
      seedColor: '#451a03'
    },
    {
      id: 'banana',
      name: 'Banana',
      radius: 38,
      points: 1,
      weight: 0.9,
      rind: '#eab308',
      innerRind: '#fef08a',
      flesh: '#fef9c3',
      juice: '#ffd166',
      seedColor: '#ca8a04'
    },
    {
      id: 'strawberry',
      name: 'Strawberry',
      radius: 30,
      points: 1,
      weight: 0.86,
      rind: '#e11d48',
      innerRind: '#fda4af',
      flesh: '#ff4d6d',
      juice: '#ff4d6d',
      seedColor: '#fde047'
    },
    {
      id: 'kiwi',
      name: 'Kiwi',
      radius: 32,
      points: 1,
      weight: 0.9,
      rind: '#78350f',
      innerRind: '#84cc16',
      flesh: '#4ade80',
      juice: '#80ed99',
      seedColor: '#052e16'
    },
    {
      id: 'pineapple',
      name: 'Pineapple',
      radius: 45,
      points: 2,
      weight: 1.06,
      rind: '#d97706',
      innerRind: '#fde047',
      flesh: '#facc15',
      juice: '#ffe66d',
      seedColor: '#b45309'
    },
    {
      id: 'dragonfruit',
      name: 'Dragonfruit',
      radius: 37,
      points: 3,
      weight: 0.94,
      rind: '#db2777',
      innerRind: '#f472b6',
      flesh: '#fdf2f8',
      juice: '#f72585',
      seedColor: '#18181b'
    }
  ];

  function drawFruitShape(ctx, fruit, r, isHalf = false, halfSide = -1) {
    ctx.save();

    if (isHalf) {
      ctx.beginPath();
      if (halfSide < 0) {
        ctx.rect(-r * 1.4, -r * 1.5, r * 2.8, r * 1.5);
      } else {
        ctx.rect(-r * 1.4, 0, r * 2.8, r * 1.5);
      }
      ctx.clip();
    }

    // Soft neon rim aura
    ctx.shadowColor = fruit.juice;
    ctx.shadowBlur = isHalf ? 8 : 14;

    if (fruit.id === 'banana') {
      // Curved banana silhouette centered vertically around y = 0 so both halves look full
      ctx.beginPath();
      ctx.moveTo(-r * 0.95, -r * 0.36);
      ctx.quadraticCurveTo(0, r * 0.72, r * 0.95, -r * 0.4);
      ctx.quadraticCurveTo(0, r * 0.08, -r * 0.95, -r * 0.36);
      ctx.closePath();
      ctx.fillStyle = fruit.rind;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Banana highlight
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, -r * 0.22);
      ctx.quadraticCurveTo(0, r * 0.28, r * 0.72, -r * 0.25);
      ctx.strokeStyle = fruit.flesh;
      ctx.lineWidth = r * 0.14;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Stem tips
      ctx.fillStyle = '#713f12';
      ctx.beginPath();
      ctx.arc(-r * 0.94, -r * 0.36, r * 0.08, 0, Math.PI * 2);
      ctx.arc(r * 0.94, -r * 0.4, r * 0.07, 0, Math.PI * 2);
      ctx.fill();
    } else if (fruit.id === 'strawberry') {
      ctx.beginPath();
      ctx.moveTo(0, r * 1.05);
      ctx.bezierCurveTo(r * 0.95, r * 0.45, r * 0.95, -r * 0.6, 0, -r * 0.78);
      ctx.bezierCurveTo(-r * 0.95, -r * 0.6, -r * 0.95, r * 0.45, 0, r * 1.05);
      ctx.closePath();
      const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r);
      grad.addColorStop(0, '#ff758f');
      grad.addColorStop(1, fruit.rind);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Seeds
      ctx.fillStyle = fruit.seedColor;
      const seedOffsets = [[-0.3, -0.2], [0.3, -0.2], [0, 0.08], [-0.24, 0.35], [0.24, 0.35], [0, 0.62]];
      for (const [sx, sy] of seedOffsets) {
        ctx.beginPath();
        ctx.ellipse(sx * r, sy * r, r * 0.04, r * 0.065, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Calyx leaves
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.74);
      ctx.lineTo(0, -r * 0.56);
      ctx.lineTo(r * 0.42, -r * 0.74);
      ctx.lineTo(0, -r * 0.98);
      ctx.closePath();
      ctx.fill();
    } else if (fruit.id === 'pineapple') {
      // Crown leaves
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#16a34a';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * r * 0.14, -r * 0.72);
        ctx.lineTo(i * r * 0.28, -r * 1.28 + Math.abs(i) * r * 0.08);
        ctx.lineTo(i * r * 0.14 + r * 0.12, -r * 0.72);
        ctx.closePath();
        ctx.fill();
      }

      // Body
      ctx.shadowColor = fruit.juice;
      ctx.shadowBlur = isHalf ? 8 : 14;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.76, r * 0.92, 0, 0, Math.PI * 2);
      const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r);
      grad.addColorStop(0, '#fbbf24');
      grad.addColorStop(1, fruit.rind);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Diamond pattern
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = -2; i <= 2; i++) {
        ctx.moveTo(-r * 0.65, i * r * 0.28 - r * 0.25);
        ctx.lineTo(r * 0.65, i * r * 0.28 + r * 0.25);
        ctx.moveTo(r * 0.65, i * r * 0.28 - r * 0.25);
        ctx.lineTo(-r * 0.65, i * r * 0.28 + r * 0.25);
      }
      ctx.stroke();
    } else {
      // Round fruits: watermelon, orange, apple, kiwi, dragonfruit
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.12, 0, 0, r);

      if (fruit.id === 'watermelon') {
        grad.addColorStop(0, '#22c55e');
        grad.addColorStop(1, '#14532d');
      } else if (fruit.id === 'orange') {
        grad.addColorStop(0, '#fdba74');
        grad.addColorStop(1, '#ea580c');
      } else if (fruit.id === 'apple') {
        grad.addColorStop(0, '#f87171');
        grad.addColorStop(1, '#b91c1c');
      } else if (fruit.id === 'kiwi') {
        grad.addColorStop(0, '#a16207');
        grad.addColorStop(1, '#451a03');
      } else {
        grad.addColorStop(0, '#f472b6');
        grad.addColorStop(1, '#be185d');
      }

      ctx.fillStyle = grad;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Watermelon stripes
      if (fruit.id === 'watermelon') {
        ctx.strokeStyle = '#052e16';
        ctx.lineWidth = r * 0.11;
        ctx.lineCap = 'round';
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.arc(i * r * 0.38, 0, r * 0.72, -Math.PI * 0.36, Math.PI * 0.36);
          ctx.stroke();
        }
      }

      // Apple stem & leaf
      if (fruit.id === 'apple') {
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = r * 0.1;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.85);
        ctx.quadraticCurveTo(r * 0.1, -r * 1.15, r * 0.22, -r * 1.18);
        ctx.stroke();

        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.ellipse(r * 0.28, -r * 0.98, r * 0.24, r * 0.11, -0.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Dragonfruit neon fins
      if (fruit.id === 'dragonfruit') {
        ctx.fillStyle = '#a3e635';
        for (let a = 0; a < 6; a++) {
          const ang = (a / 6) * Math.PI * 2;
          ctx.save();
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(r * 0.88, -r * 0.12);
          ctx.lineTo(r * 1.14, 0);
          ctx.lineTo(r * 0.88, r * 0.12);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Glossy specular highlight (whole fruit)
    if (!isHalf) {
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, -r * 0.32, r * 0.22, r * 0.11, -0.65, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fill();
    } else {
      // Cross-section sliced flesh face along cut line (y = 0)
      const cutY = halfSide < 0 ? -2 : 2;
      let cutRx = r * 0.92;
      if (fruit.id === 'pineapple') cutRx = r * 0.72;
      else if (fruit.id === 'strawberry') cutRx = r * 0.68;
      else if (fruit.id === 'banana') cutRx = r * 0.48;

      if (fruit.id !== 'banana') {
        ctx.beginPath();
        ctx.ellipse(0, cutY, cutRx, r * 0.22, 0, 0, Math.PI * 2);
        ctx.fillStyle = fruit.innerRind;
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(0, cutY, cutRx * 0.87, r * 0.16, 0, 0, Math.PI * 2);
        ctx.fillStyle = fruit.flesh;
        ctx.fill();

        // Tiny cross-section seeds
        ctx.fillStyle = fruit.seedColor;
        for (let s = -2; s <= 2; s++) {
          ctx.beginPath();
          ctx.arc(s * cutRx * 0.24, cutY, r * 0.038, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }

  function drawBombStatic(ctx, r) {
    ctx.save();

    // Metal sphere with subtle baked crimson rim glow
    ctx.shadowColor = '#ff3b5c';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    grad.addColorStop(0, '#475569');
    grad.addColorStop(0.55, '#1e293b');
    grad.addColorStop(1, '#090d16');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Fuse cap
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-r * 0.2, -r * 1.08, r * 0.4, r * 0.22);

    // Curved fuse cord
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.08);
    ctx.quadraticCurveTo(r * 0.25, -r * 1.42, r * 0.48, -r * 1.32);
    ctx.stroke();

    // Warning emblem
    ctx.fillStyle = '#ff3b5c';
    ctx.font = `900 ${Math.round(r * 0.9)}px "Space Grotesk", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✕', 0, 2);

    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     3b. OFFSCREEN SPRITE CACHE (High-DPI Pre-rendered Fruit & Bomb Sprites)
  ------------------------------------------------------------------------ */
  const SpriteCache = {
    scaleFactor: 0,
    dpr: 0,
    fruits: new Map(),
    bomb: null,

    ensure(scaleFactor, dpr) {
      if (Math.abs(this.scaleFactor - scaleFactor) < 0.005 && this.dpr === dpr && this.bomb) {
        return;
      }
      this.scaleFactor = scaleFactor;
      this.dpr = dpr;
      this.fruits.clear();

      for (const fruit of FRUITS) {
        const r = fruit.radius * scaleFactor;
        const halfExtent = Math.ceil(r * 1.65);
        this.fruits.set(fruit.id, {
          halfExtent,
          whole: this._renderFruit(fruit, r, halfExtent, false, 0),
          top: this._renderFruit(fruit, r, halfExtent, true, -1),
          bottom: this._renderFruit(fruit, r, halfExtent, true, 1)
        });
      }

      const bombR = 35 * scaleFactor;
      const bombHalfExtent = Math.ceil(bombR * 1.75);
      this.bomb = {
        halfExtent: bombHalfExtent,
        canvas: this._renderBomb(bombR, bombHalfExtent)
      };
    },

    _createCanvas(halfExtent) {
      const size = halfExtent * 2;
      const c = document.createElement('canvas');
      c.width = Math.ceil(size * this.dpr);
      c.height = Math.ceil(size * this.dpr);
      const ctx = c.getContext('2d');
      ctx.setTransform(this.dpr, 0, 0, this.dpr, halfExtent * this.dpr, halfExtent * this.dpr);
      return { canvas: c, ctx };
    },

    _renderFruit(fruit, r, halfExtent, isHalf, halfSide) {
      const { canvas, ctx } = this._createCanvas(halfExtent);
      drawFruitShape(ctx, fruit, r, isHalf, halfSide);
      return canvas;
    },

    _renderBomb(r, halfExtent) {
      const { canvas, ctx } = this._createCanvas(halfExtent);
      drawBombStatic(ctx, r);
      return canvas;
    }
  };

  function drawBomb(ctx, r, elapsed, bombSprite) {
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 12);

    // Pulsing warning halo
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.28 + pulse * 0.18), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 59, 92, ${0.14 + pulse * 0.18})`;
    ctx.fill();

    // Outer danger ring
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 59, 92, ${0.45 + pulse * 0.45})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Cached metal bomb sphere + fuse
    if (bombSprite) {
      const size = bombSprite.halfExtent * 2;
      ctx.drawImage(bombSprite.canvas, -bombSprite.halfExtent, -bombSprite.halfExtent, size, size);
    } else {
      drawBombStatic(ctx, r);
    }

    // Dynamic glowing fuse spark
    const sparkX = r * 0.48;
    const sparkY = -r * 1.32;
    ctx.beginPath();
    ctx.arc(sparkX, sparkY, 5 + pulse * 4, 0, Math.PI * 2);
    ctx.fillStyle = '#fde047';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sparkX, sparkY, 2.5 + pulse * 2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  /* ------------------------------------------------------------------------
     4. GEOMETRY HELPERS
  ------------------------------------------------------------------------ */
  function segmentCircleIntersect(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;

    if (lenSq === 0) {
      const distSq = (cx - x1) * (cx - x1) + (cy - y1) * (cy - y1);
      return { hit: distSq <= r * r, distToCenter: Math.sqrt(distSq) };
    }

    let t = ((cx - x1) * dx + (cy - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));

    const closestX = x1 + t * dx;
    const closestY = y1 + t * dy;
    const distSq = (cx - closestX) * (cx - closestX) + (cy - closestY) * (cy - closestY);
    return { hit: distSq <= r * r, distToCenter: Math.sqrt(distSq) };
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  // O(1) removal for unordered effect arrays (avoids Array.splice shifting overhead)
  function swapRemove(arr, idx) {
    const last = arr.length - 1;
    if (idx !== last) {
      arr[idx] = arr[last];
    }
    arr.pop();
  }

  /* ------------------------------------------------------------------------
     5. AMBIENT MENU BACKGROUND ANIMATION
  ------------------------------------------------------------------------ */
  class AmbientBackground {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.orbs = [];
      this.orbSprites = [];
      this.active = true;
    }

    _buildOrbSprites() {
      const colors = ['#ff2e7e', '#00f5d4', '#ffb703', '#9b5de5'];
      this.orbSprites = colors.map((color) => {
        const size = 32;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const octx = c.getContext('2d');
        const half = size / 2;
        const grad = octx.createRadialGradient(half, half, 1, half, half, half);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.28, color);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        octx.fillStyle = grad;
        octx.fillRect(0, 0, size, size);
        return c;
      });
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      if (this.orbSprites.length === 0) {
        this._buildOrbSprites();
      }

      if (this.orbs.length === 0) {
        for (let i = 0; i < 24; i++) {
          this.orbs.push({
            x: Math.random() * this.width,
            y: Math.random() * this.height,
            r: randRange(3.5, 8.5),
            vx: randRange(-18, 18),
            vy: randRange(-26, -8),
            spriteIdx: i % this.orbSprites.length,
            alpha: randRange(0.22, 0.62)
          });
        }
      }
    }

    setActive(val) {
      this.active = val;
      if (!val) {
        this.ctx.clearRect(0, 0, this.width, this.height);
      }
    }

    updateAndDraw(dt) {
      if (!this.active) return;
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);

      for (let i = 0; i < this.orbs.length; i++) {
        const orb = this.orbs[i];
        orb.x += orb.vx * dt;
        orb.y += orb.vy * dt;
        if (orb.y < -20) {
          orb.y = this.height + 20;
          orb.x = Math.random() * this.width;
        }
        if (orb.x < -20) orb.x = this.width + 20;
        if (orb.x > this.width + 20) orb.x = -20;

        const size = orb.r * 3;
        ctx.globalAlpha = orb.alpha;
        ctx.drawImage(this.orbSprites[orb.spriteIdx], orb.x - size * 0.5, orb.y - size * 0.5, size, size);
      }
      ctx.globalAlpha = 1;
    }
  }

  /* ------------------------------------------------------------------------
     6. MAIN GAME ENGINE
  ------------------------------------------------------------------------ */
  class FruitSliceGame {
    constructor(canvas, audio, ui) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.audio = audio;
      this.ui = ui;

      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = 1;
      this.scaleFactor = 1;
      this.canvasRect = { left: 0, top: 0 };
      this.maxParticles = 180;
      this.maxTrailPoints = 28;

      // Game State
      this.state = 'menu'; // 'menu' | 'playing' | 'paused' | 'dying' | 'gameover'
      this.mode = 'classic'; // 'classic' | 'time' | 'zen'
      this.score = 0;
      this.bestScore = 0;
      this.lives = 3;
      this.timeLeft = 60;
      this.lastTickSec = 60;
      this.elapsed = 0;

      // Run Stats
      this.stats = {
        sliced: 0,
        crits: 0,
        bestCombo: 0
      };

      // Entities
      this.entities = [];
      this.halves = [];
      this.particles = [];
      this.splatters = [];
      this.slashFlashes = [];
      this.floatingTexts = [];
      this.missMarkers = [];

      // Spawner
      this.spawnTimer = 0.6;
      this.dyingTimer = 0;

      // Combo Tracking
      this.comboCount = 0;
      this.comboTimer = 0;
      this.comboLastX = 0;
      this.comboLastY = 0;

      // Screen Shake
      this.shakeTime = 0;
      this.shakeIntensity = 0;

      // Blade Input Tracking
      this.isSlicing = false;
      this.activePointerId = null;
      this.prevPoint = null;
      this.trail = [];

      this._bindInput();
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.scaleFactor = clamp(Math.min(this.width, this.height) / 720, 0.72, 1.18);
      const rect = this.canvas.getBoundingClientRect();
      this.canvasRect = { left: rect.left, top: rect.top };
      SpriteCache.ensure(this.scaleFactor, this.dpr);
    }

    start(mode) {
      this.mode = mode;
      this.state = 'playing';
      this.score = 0;
      this.bestScore = StorageManager.data.modes[mode]?.bestScore || 0;
      this.lives = 3;
      this.timeLeft = 60;
      this.lastTickSec = 60;
      this.elapsed = 0;
      this.dyingTimer = 0;

      this.stats = { sliced: 0, crits: 0, bestCombo: 0 };
      this.entities = [];
      this.halves = [];
      this.particles = [];
      this.splatters = [];
      this.slashFlashes = [];
      this.floatingTexts = [];
      this.missMarkers = [];
      this.trail = [];
      this.isSlicing = false;
      this.activePointerId = null;
      this.prevPoint = null;

      this.comboCount = 0;
      this.comboTimer = 0;
      this.spawnTimer = 0.45;
      this.shakeTime = 0;

      this.audio.init();
      this.audio.setMusicMode(mode);
      this.ui.syncHud(this);
      this.ui.showScreen('gameplay');
    }

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.isSlicing = false;
      this.activePointerId = null;
      this.prevPoint = null;
      this.ui.showPause(this);
    }

    resume() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this.ui.hideModals();
    }

    stopToMenu() {
      this.state = 'menu';
      this.entities = [];
      this.halves = [];
      this.particles = [];
      this.splatters = [];
      this.slashFlashes = [];
      this.floatingTexts = [];
      this.missMarkers = [];
      this.trail = [];
      this.isSlicing = false;
      this.activePointerId = null;
      this.prevPoint = null;
      this.audio.setMusicMode('menu');
    }

    finishZenRun() {
      if (this.mode !== 'zen') return;
      this._endGame('Zen session saved! Peaceful mastery.');
    }

    _bindInput() {
      const getPos = (e) => ({
        x: e.clientX - this.canvasRect.left,
        y: e.clientY - this.canvasRect.top
      });

      const pushTrailPoint = (x, y) => {
        this.trail.push({ x, y, age: 0 });
        if (this.trail.length > this.maxTrailPoints) {
          this.trail.shift();
        }
      };

      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.state !== 'playing') return;
        this.audio.init();
        if (this.activePointerId !== null && this.activePointerId !== e.pointerId) return;
        this.activePointerId = e.pointerId;
        this.isSlicing = true;
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
        const pos = getPos(e);
        this.prevPoint = pos;
        pushTrailPoint(pos.x, pos.y);
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (this.state !== 'playing' || !this.isSlicing || e.pointerId !== this.activePointerId) return;
        const pos = getPos(e);
        if (this.prevPoint) {
          this._processSliceSegment(this.prevPoint.x, this.prevPoint.y, pos.x, pos.y);
        }
        this.prevPoint = pos;
        pushTrailPoint(pos.x, pos.y);
      });

      const endPointer = (e) => {
        if (this.activePointerId === null || e.pointerId !== this.activePointerId) return;
        this.isSlicing = false;
        this.activePointerId = null;
        this.prevPoint = null;
        this._flushCombo();
      };

      this.canvas.addEventListener('pointerup', endPointer);
      this.canvas.addEventListener('pointercancel', endPointer);
      this.canvas.addEventListener('lostpointercapture', endPointer);
      window.addEventListener('pointerup', endPointer);
      window.addEventListener('pointercancel', endPointer);

      // Extra safeguard against accidental mobile touch scrolling on canvas
      this.canvas.addEventListener(
        'touchmove',
        (e) => {
          if (this.state === 'playing') e.preventDefault();
        },
        { passive: false }
      );
    }

    _processSliceSegment(x1, y1, x2, y2) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.hypot(dx, dy);
      if (dist < 2.5) return;

      if (dist > 14) {
        this.audio.playWhoosh();
      }

      const sliceAngle = Math.atan2(dy, dx);

      for (let i = this.entities.length - 1; i >= 0; i--) {
        const ent = this.entities[i];
        if (ent.sliced) continue;

        const { hit, distToCenter } = segmentCircleIntersect(x1, y1, x2, y2, ent.x, ent.y, ent.hitRadius);
        if (!hit) continue;

        if (ent.isBomb) {
          this._handleBombHit(ent, i);
          if (this.state !== 'playing') return;
        } else {
          this._handleFruitSlice(ent, i, sliceAngle, dist, distToCenter);
        }
      }
    }

    _handleFruitSlice(ent, index, sliceAngle, swipeSpeed, distToCenter) {
      ent.sliced = true;
      this.entities.splice(index, 1);

      const fruit = ent.fruit;
      this.stats.sliced += 1;

      // Critical chance: ~10% base, up to ~17% for fast dead-center slices
      const isCenterCut = distToCenter < ent.radius * 0.34 && swipeSpeed > 18;
      const critChance = isCenterCut ? 0.17 : 0.09;
      const isCrit = Math.random() < critChance;

      let gained = fruit.points;
      if (isCrit) {
        gained += 10;
        this.stats.crits += 1;
      }

      this.score += gained;

      // Audio
      this.audio.playSlice(randRange(0.88, 1.18));
      if (isCrit) {
        this.audio.playCritical();
        this.triggerShake(0.18, 7);
        this.ui.flashScreen('rgba(0, 245, 212, 0.28)');
      }

      // Combo registration
      this.comboCount += 1;
      this.comboTimer = 0.28;
      this.comboLastX = ent.x;
      this.comboLastY = ent.y;

      // Spawn two halves splitting perpendicularly to the slice angle
      const nx = -Math.sin(sliceAngle);
      const ny = Math.cos(sliceAngle);
      const splitSpeed = 115 * this.scaleFactor;

      [-1, 1].forEach((side) => {
        this.halves.push({
          fruit,
          x: ent.x + nx * side * 6,
          y: ent.y + ny * side * 6,
          vx: ent.vx + nx * side * splitSpeed + Math.cos(sliceAngle) * 35,
          vy: ent.vy + ny * side * splitSpeed - 45,
          radius: ent.radius,
          angle: sliceAngle,
          spin: side * randRange(2.4, 4.8),
          halfSide: side,
          alpha: 1
        });
      });

      // Background Juice Splatter
      this.splatters.push({
        x: ent.x,
        y: ent.y,
        color: fruit.juice,
        radius: ent.radius * randRange(1.05, 1.45),
        alpha: 0.46,
        blobs: Array.from({ length: 7 }, () => ({
          ox: randRange(-ent.radius * 0.85, ent.radius * 0.85),
          oy: randRange(-ent.radius * 0.85, ent.radius * 0.85),
          r: randRange(4, ent.radius * 0.38)
        }))
      });
      if (this.splatters.length > 26) this.splatters.shift();

      // Juice Droplets
      const dropCount = isCrit ? 24 : 14;
      for (let p = 0; p < dropCount; p++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = randRange(120, isCrit ? 520 : 380) * this.scaleFactor;
        this._spawnParticle({
          x: ent.x,
          y: ent.y,
          vx: Math.cos(ang) * spd + ent.vx * 0.35,
          vy: Math.sin(ang) * spd + ent.vy * 0.35,
          r: randRange(2.5, isCrit ? 7.5 : 6) * this.scaleFactor,
          color: isCrit && p % 3 === 0 ? '#00f5d4' : fruit.juice,
          life: randRange(0.38, 0.72),
          maxLife: 0.72,
          gravity: 540
        });
      }

      // Blade Slash Flash Line
      this.slashFlashes.push({
        x: ent.x,
        y: ent.y,
        angle: sliceAngle,
        len: ent.radius * 3.1,
        color: isCrit ? '#00f5d4' : '#ffffff',
        life: 0.16,
        maxLife: 0.16
      });

      // Floating Text
      this.floatingTexts.push({
        x: ent.x,
        y: ent.y - 10,
        text: isCrit ? `CRITICAL +${gained}!` : `+${gained}`,
        color: isCrit ? '#00f5d4' : '#ffd166',
        size: isCrit ? 26 : 20,
        life: isCrit ? 1.05 : 0.72,
        maxLife: isCrit ? 1.05 : 0.72,
        vy: -78
      });

      this.ui.updateScore(this);
    }

    _spawnParticle(particle) {
      if (this.particles.length >= this.maxParticles) {
        // Overwrite oldest slot to keep frame times bounded
        this.particles.shift();
      }
      this.particles.push(particle);
    }

    _flushCombo(silent = false) {
      if (this.comboCount >= 3) {
        const bonus = this.comboCount;
        this.score += bonus;
        if (this.comboCount > this.stats.bestCombo) {
          this.stats.bestCombo = this.comboCount;
        }
        if (!silent) {
          this.audio.playCombo(this.comboCount);
          this.ui.showComboBadge(this.comboCount);
          this.ui.updateScore(this);

          this.floatingTexts.push({
            x: clamp(this.comboLastX, 90, this.width - 90),
            y: clamp(this.comboLastY - 35, 90, this.height - 90),
            text: `${this.comboCount} FRUIT COMBO! +${bonus}`,
            color: '#ff2e7e',
            size: 25,
            life: 1.15,
            maxLife: 1.15,
            vy: -65
          });

          if (this.comboCount >= 4) {
            this.triggerShake(0.2, 8);
          }
        }
      }
      this.comboCount = 0;
      this.comboTimer = 0;
    }

    _handleBombHit(ent, index) {
      this.entities.splice(index, 1);
      this.comboCount = 0;
      this.comboTimer = 0;
      this.audio.playExplosion();
      this.triggerShake(0.45, 18);
      this.ui.flashScreen('rgba(255, 59, 92, 0.75)');

      // Explosion embers
      for (let p = 0; p < 40; p++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = randRange(160, 680) * this.scaleFactor;
        const colors = ['#ff3b5c', '#ff9f1c', '#fde047', '#ffffff'];
        this._spawnParticle({
          x: ent.x,
          y: ent.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: randRange(3, 9) * this.scaleFactor,
          color: colors[p % colors.length],
          life: randRange(0.45, 0.9),
          maxLife: 0.9,
          gravity: 300
        });
      }

      if (this.mode === 'classic') {
        this.state = 'dying';
        this.dyingTimer = 0.58;
        this.isSlicing = false;
      } else if (this.mode === 'time') {
        this.score = Math.max(0, this.score - 10);
        this.ui.updateScore(this);
        this.floatingTexts.push({
          x: ent.x,
          y: ent.y,
          text: '-10 BOMB!',
          color: '#ff3b5c',
          size: 28,
          life: 1.0,
          maxLife: 1.0,
          vy: -70
        });
      }
    }

    _endGame(reason) {
      this.state = 'gameover';
      this.isSlicing = false;
      this.activePointerId = null;
      this._flushCombo(true);
      this.ui.updateScore(this, false);

      const result = StorageManager.recordRun(this.mode, {
        score: this.score,
        sliced: this.stats.sliced,
        bestCombo: this.stats.bestCombo,
        crits: this.stats.crits
      });

      this.audio.playGameOver(result.isNewRecord);
      this.ui.showGameOver(this, reason, result);
    }

    triggerShake(duration, intensity) {
      this.shakeTime = Math.max(this.shakeTime, duration);
      this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    }

    _getDifficulty() {
      if (this.mode === 'time') {
        return 1 + (60 - this.timeLeft) / 35 + Math.min(1.2, this.score / 80);
      }
      if (this.mode === 'zen') {
        return 1 + Math.min(1.4, this.score / 75);
      }
      return 1 + Math.min(2.3, this.score / 42);
    }

    _spawnWave() {
      const diff = this._getDifficulty();
      const maxWave = this.mode === 'zen' ? 5 : Math.min(6, Math.floor(2 + diff * 1.35));
      const minWave = diff > 1.8 ? 2 : 1;
      const count = Math.floor(randRange(minWave, maxWave + 0.99));

      const gravity = Math.max(760, this.height * 1.15);
      const marginX = Math.max(54, this.width * 0.1);

      let bombChance = 0;
      if (this.mode === 'classic' && this.score >= 3) {
        bombChance = clamp(0.08 + (diff - 1) * 0.075, 0.08, 0.25);
      } else if (this.mode === 'time') {
        bombChance = clamp(0.11 + (diff - 1) * 0.04, 0.11, 0.2);
      }

      let spawnedBomb = false;
      const waveFruitXs = [];

      for (let i = 0; i < count; i++) {
        // Avoid spawning a bomb if no fruit is in the wave or on the very first entity
        const isBomb = !spawnedBomb && count > 1 && i > 0 && Math.random() < bombChance;
        if (isBomb) spawnedBomb = true;

        const fruit = FRUITS[Math.floor(Math.random() * FRUITS.length)];
        // Rare dragonfruit slightly less frequent
        const chosenFruit =
          fruit.id === 'dragonfruit' && Math.random() < 0.55
            ? FRUITS[Math.floor(Math.random() * (FRUITS.length - 1))]
            : fruit;

        const baseRadius = (isBomb ? 35 : chosenFruit.radius) * this.scaleFactor;
        let spawnX = randRange(marginX, this.width - marginX);

        // Keep bombs horizontally separated from fruits in the same wave
        if (isBomb && waveFruitXs.length > 0 && this.width > marginX * 2 + baseRadius * 4) {
          for (let attempt = 0; attempt < 6; attempt++) {
            const tooClose = waveFruitXs.some((fx) => Math.abs(fx - spawnX) < baseRadius * 2.6);
            if (!tooClose) break;
            spawnX = randRange(marginX, this.width - marginX);
          }
        } else {
          waveFruitXs.push(spawnX);
        }

        const spawnOffset = randRange(12, 48) + i * 16;
        const spawnY = this.height + baseRadius + spawnOffset;

        // Aim gently toward the center area so fruits arc nicely into the upper-middle playfield
        const targetX = randRange(this.width * 0.2, this.width * 0.8);
        const apexHeight = randRange(this.height * 0.58, this.height * 0.85);
        const weightScale = isBomb ? 0.94 : 0.94 + (chosenFruit.weight - 0.9) * 0.35;
        const travelHeight = (apexHeight + baseRadius + spawnOffset) * weightScale;
        const vy = -Math.sqrt(2 * gravity * travelHeight);
        const flightTime = (2 * Math.abs(vy)) / gravity;
        const vx = (targetX - spawnX) / Math.max(0.75, flightTime * 0.72);

        this.entities.push({
          isBomb,
          fruit: isBomb ? null : chosenFruit,
          x: spawnX,
          y: spawnY,
          vx,
          vy,
          radius: baseRadius,
          hitRadius: baseRadius * (isBomb ? 0.86 : 1.14),
          angle: randRange(0, Math.PI * 2),
          spin: randRange(-3.2, 3.2),
          sliced: false,
          enteredScreen: false
        });

        if (isBomb) {
          this.audio.playBombSpawn();
        }
      }

      // Next wave delay
      const baseDelay = this.mode === 'time' ? 1.25 : this.mode === 'zen' ? 1.45 : 1.7;
      this.spawnTimer = clamp(baseDelay / (0.85 + diff * 0.35), 0.68, 1.85);
    }

    update(dt) {
      if (this.state === 'paused' || this.state === 'menu') return;

      if (this.state === 'gameover') {
        this._updateVisualEffects(dt);
        return;
      }

      this.elapsed += dt;

      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dt);
      }

      // Dying beat after Classic Bomb hit (keep existing entities moving naturally)
      if (this.state === 'dying') {
        const gravity = Math.max(760, this.height * 1.15);
        for (let i = this.entities.length - 1; i >= 0; i--) {
          const ent = this.entities[i];
          ent.x += ent.vx * dt;
          ent.y += ent.vy * dt;
          ent.vy += gravity * dt;
          ent.angle += ent.spin * dt;
        }
        this.dyingTimer -= dt;
        this._updateVisualEffects(dt);
        if (this.dyingTimer <= 0) {
          this._endGame('Boom! You sliced an explosive bomb.');
        }
        return;
      }

      // Time Attack Countdown
      if (this.mode === 'time') {
        this.timeLeft -= dt;
        const ceilSec = Math.max(0, Math.ceil(this.timeLeft));
        if (ceilSec !== this.lastTickSec) {
          this.lastTickSec = ceilSec;
          this.ui.updateTimer(ceilSec);
          if (ceilSec <= 10 && ceilSec > 0) {
            this.audio.playTick();
          }
        }
        if (this.timeLeft <= 0) {
          this._endGame("Time's up! 60-second blitz complete.");
          return;
        }
      }

      // Combo window countdown
      if (this.comboCount > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) {
          this._flushCombo();
        }
      }

      // Spawner
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this._spawnWave();
      }

      const gravity = Math.max(760, this.height * 1.15);

      // Update active fruits & bombs
      for (let i = this.entities.length - 1; i >= 0; i--) {
        const ent = this.entities[i];
        ent.x += ent.vx * dt;
        ent.y += ent.vy * dt;
        ent.vy += gravity * dt;
        ent.angle += ent.spin * dt;

        // Soft horizontal bounce off viewport walls
        if (ent.x < ent.radius && ent.vx < 0) {
          ent.x = ent.radius;
          ent.vx *= -0.7;
        } else if (ent.x > this.width - ent.radius && ent.vx > 0) {
          ent.x = this.width - ent.radius;
          ent.vx *= -0.7;
        }

        if (ent.y < this.height - ent.radius * 0.5) {
          ent.enteredScreen = true;
        }

        // Bomb fuse sparks
        if (ent.isBomb && Math.random() < 0.35) {
          const sparkAngle = ent.angle - 1.22;
          const sx = ent.x + Math.cos(sparkAngle) * ent.radius * 1.4;
          const sy = ent.y + Math.sin(sparkAngle) * ent.radius * 1.4;
          this._spawnParticle({
            x: sx,
            y: sy,
            vx: randRange(-60, 60),
            vy: randRange(-90, -20),
            r: randRange(1.8, 3.6),
            color: Math.random() < 0.5 ? '#fde047' : '#ff6b35',
            life: 0.25,
            maxLife: 0.25,
            gravity: 160
          });
        }

        // Dropped off bottom
        if (ent.vy > 0 && ent.y > this.height + ent.radius * 1.8) {
          this.entities.splice(i, 1);

          if (!ent.isBomb && ent.enteredScreen && this.mode === 'classic') {
            this.lives -= 1;
            this.audio.playLifeLost();
            this.ui.updateLives(this.lives);
            this.triggerShake(0.16, 6);

            this.missMarkers.push({
              x: clamp(ent.x, 36, this.width - 36),
              y: this.height - 42,
              life: 0.9,
              maxLife: 0.9
            });

            if (this.lives <= 0) {
              this._endGame('You missed 3 fruits!');
              return;
            }
          }
        }
      }

      this._updateVisualEffects(dt);
    }

    _updateVisualEffects(dt) {
      const gravity = Math.max(760, this.height * 1.15);

      // Update sliced halves
      for (let i = this.halves.length - 1; i >= 0; i--) {
        const h = this.halves[i];
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.vy += gravity * dt;
        h.angle += h.spin * dt;
        if (h.y > this.height + h.radius * 2) {
          swapRemove(this.halves, i);
        }
      }

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.life -= dt;
        if (p.life <= 0) swapRemove(this.particles, i);
      }

      // Splatters (preserve oldest-first draw order via splice)
      for (let i = this.splatters.length - 1; i >= 0; i--) {
        const s = this.splatters[i];
        s.alpha -= dt * 0.11;
        if (s.alpha <= 0) this.splatters.splice(i, 1);
      }

      // Slash flashes
      for (let i = this.slashFlashes.length - 1; i >= 0; i--) {
        const f = this.slashFlashes[i];
        f.life -= dt;
        if (f.life <= 0) swapRemove(this.slashFlashes, i);
      }

      // Floating texts
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const t = this.floatingTexts[i];
        t.y += t.vy * dt;
        t.life -= dt;
        if (t.life <= 0) swapRemove(this.floatingTexts, i);
      }

      // Miss markers
      for (let i = this.missMarkers.length - 1; i >= 0; i--) {
        this.missMarkers[i].life -= dt;
        if (this.missMarkers[i].life <= 0) swapRemove(this.missMarkers, i);
      }

      // Blade trail decay (preserve chronological order)
      for (let i = this.trail.length - 1; i >= 0; i--) {
        this.trail[i].age += dt;
        if (this.trail[i].age > 0.15) {
          this.trail.splice(i, 1);
        }
      }
    }

    draw() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);

      if (this.state === 'menu') return;

      SpriteCache.ensure(this.scaleFactor, this.dpr);

      ctx.save();

      // Camera shake
      if (this.shakeTime > 0) {
        const mag = this.shakeIntensity * (this.shakeTime / 0.35);
        ctx.translate(randRange(-mag, mag), randRange(-mag, mag));
      }

      // 1. Juice Splatters (no per-item save/restore)
      for (let i = 0; i < this.splatters.length; i++) {
        const s = this.splatters[i];
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius * 0.58, 0, Math.PI * 2);
        for (let j = 0; j < s.blobs.length; j++) {
          const b = s.blobs[j];
          ctx.moveTo(s.x + b.ox + b.r, s.y + b.oy);
          ctx.arc(s.x + b.ox, s.y + b.oy, b.r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 2. Sliced Halves (cached offscreen sprites)
      for (let i = 0; i < this.halves.length; i++) {
        const h = this.halves[i];
        const entry = SpriteCache.fruits.get(h.fruit.id);
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.rotate(h.angle);
        if (entry) {
          const sprite = h.halfSide < 0 ? entry.top : entry.bottom;
          const size = entry.halfExtent * 2;
          ctx.drawImage(sprite, -entry.halfExtent, -entry.halfExtent, size, size);
        } else {
          drawFruitShape(ctx, h.fruit, h.radius, true, h.halfSide);
        }
        ctx.restore();
      }

      // 3. Whole Fruits & Bombs (cached offscreen sprites)
      for (let i = 0; i < this.entities.length; i++) {
        const ent = this.entities[i];
        ctx.save();
        ctx.translate(ent.x, ent.y);
        ctx.rotate(ent.angle);
        if (ent.isBomb) {
          drawBomb(ctx, ent.radius, this.elapsed, SpriteCache.bomb);
        } else {
          const entry = SpriteCache.fruits.get(ent.fruit.id);
          if (entry) {
            const size = entry.halfExtent * 2;
            ctx.drawImage(entry.whole, -entry.halfExtent, -entry.halfExtent, size, size);
          } else {
            drawFruitShape(ctx, ent.fruit, ent.radius, false, 0);
          }
        }
        ctx.restore();
      }

      // 4. Particles (soft halo + core, zero shadowBlur)
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const ratio = clamp(p.life / p.maxLife, 0, 1);
        const radius = Math.max(0.8, p.r * ratio);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = ratio * 0.28;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius * 1.9, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = ratio;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 5. Slash Flash Lines (layered neon glow without shadowBlur)
      ctx.lineCap = 'round';
      for (let i = 0; i < this.slashFlashes.length; i++) {
        const f = this.slashFlashes[i];
        const alpha = clamp(f.life / f.maxLife, 0, 1);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);

        ctx.globalAlpha = alpha * 0.32;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 14 * alpha;
        ctx.beginPath();
        ctx.moveTo(-f.len * 0.5, 0);
        ctx.lineTo(f.len * 0.5, 0);
        ctx.stroke();

        ctx.globalAlpha = alpha;
        ctx.lineWidth = 4.5 * alpha;
        ctx.beginPath();
        ctx.moveTo(-f.len * 0.5, 0);
        ctx.lineTo(f.len * 0.5, 0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      // 6. Blade Trail Ribbon
      if (this.trail.length >= 2) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const isHot = this.comboCount >= 2;
        for (let i = 1; i < this.trail.length; i++) {
          const p0 = this.trail[i - 1];
          const p1 = this.trail[i];
          const lifeRatio = clamp(1 - p1.age / 0.15, 0, 1);
          const progress = i / this.trail.length;

          // Outer neon glow
          ctx.strokeStyle = isHot
            ? `rgba(255, 46, 126, ${lifeRatio * 0.85})`
            : `rgba(0, 245, 212, ${lifeRatio * 0.85})`;
          ctx.lineWidth = Math.max(2, progress * 14 * lifeRatio);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();

          // White razor core
          ctx.strokeStyle = `rgba(255, 255, 255, ${lifeRatio})`;
          ctx.lineWidth = Math.max(1, progress * 5 * lifeRatio);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }

      // 7. Miss '✕' Markers (layered stroke/fill without shadowBlur)
      if (this.missMarkers.length > 0) {
        ctx.font = '800 30px "Space Grotesk", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        for (let i = 0; i < this.missMarkers.length; i++) {
          const m = this.missMarkers[i];
          const alpha = clamp(m.life / m.maxLife, 0, 1);
          ctx.globalAlpha = alpha * 0.4;
          ctx.strokeStyle = '#ff3b5c';
          ctx.lineWidth = 6;
          ctx.strokeText('✕', m.x, m.y);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#ff3b5c';
          ctx.fillText('✕', m.x, m.y);
        }
        ctx.globalAlpha = 1;
      }

      // 8. Floating Popups (crisp dark outline + bright fill, zero shadowBlur)
      if (this.floatingTexts.length > 0) {
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        for (let i = 0; i < this.floatingTexts.length; i++) {
          const t = this.floatingTexts[i];
          const alpha = clamp(t.life / t.maxLife, 0, 1);
          ctx.globalAlpha = alpha;
          ctx.font = `800 ${t.size}px "Space Grotesk", sans-serif`;
          ctx.strokeStyle = 'rgba(7, 10, 23, 0.82)';
          ctx.lineWidth = 4;
          ctx.strokeText(t.text, t.x, t.y);
          ctx.fillStyle = t.color;
          ctx.fillText(t.text, t.x, t.y);
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
     7. UI MANAGER (Screens, HUD, Modals, High Score Table)
  ------------------------------------------------------------------------ */
  class UIManager {
    constructor(audio) {
      this.audio = audio;
      this.activeHsTab = 'classic';
      this.comboHideTimer = null;
      this.flashTimer = null;
      this.scoreBumpTimer = null;

      this.screens = {
        welcome: document.getElementById('screen-welcome'),
        modes: document.getElementById('screen-modes'),
        gameplay: document.getElementById('screen-gameplay'),
        pause: document.getElementById('screen-pause'),
        gameover: document.getElementById('screen-gameover'),
        highscores: document.getElementById('screen-highscores')
      };

      this.els = {
        fxFlash: document.getElementById('fx-flash'),
        hudScore: document.getElementById('hud-score'),
        hudBest: document.getElementById('hud-best'),
        hudModePill: document.getElementById('hud-mode-pill'),
        hudComboBadge: document.getElementById('hud-combo-badge'),
        hudLives: document.getElementById('hud-lives'),
        hudTimer: document.getElementById('hud-timer'),
        hudTimerVal: document.getElementById('hud-timer-val'),
        hudZenPill: document.getElementById('hud-zen-pill'),

        pauseScore: document.getElementById('pause-score'),
        pauseSliced: document.getElementById('pause-sliced'),
        btnZenFinish: document.getElementById('btn-zen-finish'),

        gameoverBadge: document.getElementById('gameover-badge'),
        newRecordBanner: document.getElementById('new-record-banner'),
        gameoverTitle: document.getElementById('gameover-title'),
        gameoverReason: document.getElementById('gameover-reason'),
        gameoverScore: document.getElementById('gameover-score'),
        gameoverBest: document.getElementById('gameover-best'),
        gameoverSliced: document.getElementById('gameover-sliced'),
        gameoverCombo: document.getElementById('gameover-combo'),
        gameoverCrits: document.getElementById('gameover-crits'),

        hsBestScore: document.getElementById('hs-best-score'),
        hsGamesPlayed: document.getElementById('hs-games-played'),
        hsBestCombo: document.getElementById('hs-best-combo'),
        hsTotalSliced: document.getElementById('hs-total-sliced'),
        hsTableBody: document.getElementById('hs-table-body')
      };
    }

    showScreen(name) {
      Object.entries(this.screens).forEach(([key, el]) => {
        if (key === name) {
          el.classList.add('screen--active');
        } else {
          el.classList.remove('screen--active');
        }
      });

      if (name === 'welcome' || name === 'modes') {
        this.refreshBestBadges();
      }
      if (name === 'highscores') {
        this.renderHighScores(this.activeHsTab);
      }
    }

    hideModals() {
      this.screens.pause.classList.remove('screen--active');
      this.screens.gameover.classList.remove('screen--active');
    }

    refreshBestBadges() {
      const m = StorageManager.data.modes;
      document.getElementById('welcome-best-classic').textContent = m.classic.bestScore;
      document.getElementById('welcome-best-time').textContent = m.time.bestScore;
      document.getElementById('welcome-best-zen').textContent = m.zen.bestScore;

      document.getElementById('mode-best-classic').textContent = m.classic.bestScore;
      document.getElementById('mode-best-time').textContent = m.time.bestScore;
      document.getElementById('mode-best-zen').textContent = m.zen.bestScore;
    }

    syncHud(game) {
      const modeNames = { classic: 'CLASSIC', time: 'TIME ATTACK', zen: 'ZEN MODE' };
      this.els.hudModePill.textContent = modeNames[game.mode] || 'CLASSIC';
      this.els.hudScore.textContent = game.score;
      this.els.hudBest.textContent = Math.max(game.bestScore, game.score);

      this.els.hudLives.classList.toggle('hidden', game.mode !== 'classic');
      this.els.hudTimer.classList.toggle('hidden', game.mode !== 'time');
      this.els.hudZenPill.classList.toggle('hidden', game.mode !== 'zen');

      this.els.hudTimer.classList.remove('is-urgent');
      this.els.hudTimerVal.textContent = '60';
      this.updateLives(game.lives);
      this.els.hudComboBadge.classList.add('hidden');
    }

    updateScore(game, animate = true) {
      this.els.hudScore.textContent = game.score;
      this.els.hudBest.textContent = Math.max(game.bestScore, game.score);
      if (!animate) return;
      this.els.hudScore.classList.add('bump');
      clearTimeout(this.scoreBumpTimer);
      this.scoreBumpTimer = setTimeout(() => {
        this.els.hudScore.classList.remove('bump');
      }, 130);
    }

    updateLives(livesRemaining) {
      const lostCount = Math.max(0, 3 - livesRemaining);
      const icons = this.els.hudLives.querySelectorAll('.life-x');
      icons.forEach((icon, idx) => {
        icon.classList.toggle('lost', idx < lostCount);
      });
    }

    updateTimer(sec) {
      this.els.hudTimerVal.textContent = sec;
      this.els.hudTimer.classList.toggle('is-urgent', sec <= 10);
    }

    showComboBadge(count) {
      this.els.hudComboBadge.textContent = `${count}x COMBO!`;
      this.els.hudComboBadge.classList.remove('hidden');
      clearTimeout(this.comboHideTimer);
      this.comboHideTimer = setTimeout(() => {
        this.els.hudComboBadge.classList.add('hidden');
      }, 1150);
    }

    flashScreen(colorCss) {
      this.els.fxFlash.style.background = `radial-gradient(circle, ${colorCss} 0%, transparent 90%)`;
      this.els.fxFlash.classList.add('fx-flash--active');
      clearTimeout(this.flashTimer);
      this.flashTimer = setTimeout(() => {
        this.els.fxFlash.classList.remove('fx-flash--active');
      }, 140);
    }

    showPause(game) {
      this.els.pauseScore.textContent = game.score;
      this.els.pauseSliced.textContent = game.stats.sliced;
      this.els.btnZenFinish.classList.toggle('hidden', game.mode !== 'zen');
      this.screens.pause.classList.add('screen--active');
    }

    showGameOver(game, reason, result) {
      this.screens.pause.classList.remove('screen--active');
      this.els.gameoverBadge.textContent = game.mode === 'zen' ? 'ZEN COMPLETE' : 'GAME OVER';
      this.els.gameoverBadge.classList.toggle('modal-badge--danger', game.mode === 'classic');
      this.els.newRecordBanner.classList.toggle('hidden', !result.isNewRecord);
      this.els.gameoverTitle.textContent = result.isNewRecord ? 'NEW RECORD!' : 'RUN COMPLETE';
      this.els.gameoverReason.textContent = reason;

      this.els.gameoverScore.textContent = game.score;
      this.els.gameoverBest.textContent = result.bestScore;
      this.els.gameoverSliced.textContent = game.stats.sliced;
      this.els.gameoverCombo.textContent = `${game.stats.bestCombo}x`;
      this.els.gameoverCrits.textContent = game.stats.crits;

      this.screens.gameover.classList.add('screen--active');
    }

    renderHighScores(mode) {
      this.activeHsTab = mode;
      document.querySelectorAll('.hs-tab').forEach((tab) => {
        const isActive = tab.dataset.hsTab === mode;
        tab.classList.toggle('hs-tab--active', isActive);
        tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });

      const data = StorageManager.data.modes[mode];
      this.els.hsBestScore.textContent = data.bestScore;
      this.els.hsGamesPlayed.textContent = data.gamesPlayed;
      this.els.hsBestCombo.textContent = `${data.bestCombo}x`;
      this.els.hsTotalSliced.textContent = data.totalSliced;

      if (!data.runs || data.runs.length === 0) {
        this.els.hsTableBody.innerHTML =
          '<tr><td colspan="5" class="hs-empty">No runs recorded yet. Grab a blade and play!</td></tr>';
        return;
      }

      this.els.hsTableBody.innerHTML = data.runs
        .map(
          (run, idx) => `
          <tr>
            <td class="${idx === 0 ? 'hs-rank-1' : ''}">#${idx + 1}</td>
            <td class="${idx === 0 ? 'hs-rank-1' : ''}"><strong>${run.score}</strong></td>
            <td>${run.sliced}</td>
            <td>${run.bestCombo}x</td>
            <td>${run.date}</td>
          </tr>
        `
        )
        .join('');
    }

    syncAudioIcons() {
      const { sfxEnabled, musicEnabled } = StorageManager.data.settings;

      document.querySelectorAll('[data-action="toggle-sfx"]').forEach((btn) => {
        btn.classList.toggle('is-muted', !sfxEnabled);
        btn.querySelector('.icon-sfx-on')?.classList.toggle('hidden', !sfxEnabled);
        btn.querySelector('.icon-sfx-off')?.classList.toggle('hidden', sfxEnabled);
      });

      document.querySelectorAll('[data-action="toggle-music"]').forEach((btn) => {
        btn.classList.toggle('is-muted', !musicEnabled);
        btn.querySelector('.icon-music-on')?.classList.toggle('hidden', !musicEnabled);
        btn.querySelector('.icon-music-off')?.classList.toggle('hidden', musicEnabled);
      });

      document.querySelectorAll('.sfx-status-text').forEach((el) => {
        el.textContent = `SFX: ${sfxEnabled ? 'ON' : 'OFF'}`;
      });
      document.querySelectorAll('.music-status-text').forEach((el) => {
        el.textContent = `Music: ${musicEnabled ? 'ON' : 'OFF'}`;
      });
    }
  }

  /* ------------------------------------------------------------------------
     8. BOOTSTRAP & EVENT WIRING
  ------------------------------------------------------------------------ */
  function bootstrap() {
    StorageManager.load();

    const audio = new AudioEngine();
    audio.setSfxEnabled(StorageManager.data.settings.sfxEnabled);
    audio.setMusicEnabled(StorageManager.data.settings.musicEnabled);

    const ui = new UIManager(audio);
    ui.syncAudioIcons();
    ui.refreshBestBadges();

    const bgCanvas = document.getElementById('bg-canvas');
    const gameCanvas = document.getElementById('game-canvas');

    const ambient = new AmbientBackground(bgCanvas);
    const game = new FruitSliceGame(gameCanvas, audio, ui);

    const handleResize = () => {
      ambient.resize();
      game.resize();
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    // Navigation & Screen Controls
    let lastNonHsScreen = 'welcome';

    document.getElementById('btn-play-now').addEventListener('click', () => {
      audio.playClick();
      ui.showScreen('modes');
    });

    document.getElementById('btn-open-highscores').addEventListener('click', () => {
      audio.playClick();
      lastNonHsScreen = 'welcome';
      ui.showScreen('highscores');
    });

    document.getElementById('btn-modes-back').addEventListener('click', () => {
      audio.playClick();
      ui.showScreen('welcome');
    });

    document.getElementById('btn-scores-back').addEventListener('click', () => {
      audio.playClick();
      ui.showScreen(lastNonHsScreen);
    });

    // Mode Selection Buttons
    document.querySelectorAll('.start-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.playClick();
        const mode = btn.dataset.mode;
        ambient.setActive(false);
        game.start(mode);
      });
    });

    // Pause & Game Over Actions
    document.getElementById('btn-pause').addEventListener('click', () => {
      audio.playClick();
      game.pause();
    });

    document.getElementById('btn-resume').addEventListener('click', () => {
      audio.playClick();
      game.resume();
    });

    document.getElementById('btn-restart-pause').addEventListener('click', () => {
      audio.playClick();
      ui.hideModals();
      game.start(game.mode);
    });

    document.getElementById('btn-zen-finish').addEventListener('click', () => {
      audio.playClick();
      game.finishZenRun();
    });

    document.getElementById('btn-quit-modes').addEventListener('click', () => {
      audio.playClick();
      ui.hideModals();
      game.stopToMenu();
      ambient.setActive(true);
      ui.showScreen('modes');
    });

    document.getElementById('btn-play-again').addEventListener('click', () => {
      audio.playClick();
      ui.hideModals();
      game.start(game.mode);
    });

    document.getElementById('btn-gameover-modes').addEventListener('click', () => {
      audio.playClick();
      ui.hideModals();
      game.stopToMenu();
      ambient.setActive(true);
      ui.showScreen('modes');
    });

    document.getElementById('btn-gameover-scores').addEventListener('click', () => {
      audio.playClick();
      ui.hideModals();
      game.stopToMenu();
      ambient.setActive(true);
      lastNonHsScreen = 'modes';
      ui.activeHsTab = game.mode;
      ui.showScreen('highscores');
    });

    // High Score Tabs & Reset
    document.querySelectorAll('.hs-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        audio.playClick();
        ui.renderHighScores(tab.dataset.hsTab);
      });
    });

    const resetBtn = document.getElementById('btn-reset-scores');
    let resetConfirmTimer = null;
    resetBtn.addEventListener('click', () => {
      audio.playClick();
      if (resetBtn.dataset.armed !== 'true') {
        resetBtn.dataset.armed = 'true';
        resetBtn.textContent = 'Confirm Reset?';
        clearTimeout(resetConfirmTimer);
        resetConfirmTimer = setTimeout(() => {
          resetBtn.dataset.armed = 'false';
          resetBtn.textContent = 'Reset Records';
        }, 3000);
        return;
      }
      clearTimeout(resetConfirmTimer);
      resetBtn.dataset.armed = 'false';
      resetBtn.textContent = 'Reset Records';
      StorageManager.resetScores();
      ui.refreshBestBadges();
      ui.renderHighScores(ui.activeHsTab);
    });

    // Unlock Web Audio on first user interaction even if SFX is muted
    const unlockAudio = () => {
      audio.init();
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });

    // Audio Toggle Buttons (shared across all screens)
    document.querySelectorAll('[data-action="toggle-sfx"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = !StorageManager.data.settings.sfxEnabled;
        StorageManager.data.settings.sfxEnabled = next;
        StorageManager.save();
        audio.setSfxEnabled(next);
        if (next) audio.playClick();
        ui.syncAudioIcons();
      });
    });

    document.querySelectorAll('[data-action="toggle-music"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.init();
        const next = !StorageManager.data.settings.musicEnabled;
        StorageManager.data.settings.musicEnabled = next;
        StorageManager.save();
        audio.setMusicEnabled(next);
        audio.playClick();
        ui.syncAudioIcons();
      });
    });

    // Keyboard Shortcuts (Esc / P to Pause/Resume)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        if (game.state === 'playing') {
          game.pause();
        } else if (game.state === 'paused') {
          game.resume();
        }
      }
    });

    // Auto-pause when tab loses visibility
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (game.state === 'playing') game.pause();
        if (audio.ctx && audio.ctx.state === 'running') {
          audio.ctx.suspend().catch(() => {});
        }
      } else if (audio.ctx && audio.ctx.state === 'suspended' && (audio.musicEnabled || audio.sfxEnabled)) {
        audio.ctx.resume().catch(() => {});
      }
    });

    // Main requestAnimationFrame Loop with Delta Time
    let lastTime = performance.now();
    function frame(now) {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      ambient.updateAndDraw(dt);
      game.update(dt);
      game.draw();

      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
