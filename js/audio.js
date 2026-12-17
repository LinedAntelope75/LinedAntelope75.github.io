(function (global) {
  'use strict';

  const WaveformIO = (global.WaveformIO = global.WaveformIO || {});

  class ProceduralAudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.mixBus = null;
      this.delaySend = null;
      this.compressor = null;
      this.analyser = null;
      this.noiseBuffer = null;

      this.boostGain = null;
      this.boostOsc = null;
      this.boostFilter = null;

      this.muted = false;
      this.running = false;
      this.activeZoneIndex = 0;

      this.schedulerTimer = null;
      this.nextNoteTime = 0;
      this.stepIndex = 0;
      this.barIndex = 0;

      this.freqData = null;
      this.timeData = null;
      this.waveSamples = new Float32Array(128);
      this.spectrumBins = new Float32Array(12);

      this.bass = 0;
      this.mid = 0;
      this.high = 0;
      this.overall = 0;
      this.beatPulse = 0;

      this.sonarEvents = [];
      this._fallbackPhase = 0;
      this._lastClipSoundTime = 0;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }

      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();

      this.mixBus = this.ctx.createGain();
      this.mixBus.gain.value = 0.9;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.16;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.68;

      // Electroacoustic stereo/spatial delay bus
      const delay = this.ctx.createDelay(1.0);
      delay.delayTime.value = 0.27;
      const delayFilter = this.ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 2100;
      const delayFeedback = this.ctx.createGain();
      delayFeedback.gain.value = 0.28;

      this.delaySend = this.ctx.createGain();
      this.delaySend.gain.value = 0.34;

      this.delaySend.connect(delay);
      delay.connect(delayFilter);
      delayFilter.connect(delayFeedback);
      delayFeedback.connect(delay);
      delayFilter.connect(this.mixBus);

      // Routing: mixBus -> compressor -> analyser -> masterGain -> destination
      // Putting analyser before masterGain keeps visual telemetry reactive even when muted.
      this.mixBus.connect(this.compressor);
      this.compressor.connect(this.analyser);
      this.analyser.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Uint8Array(this.analyser.fftSize);

      // Pre-generate 1.5s white noise buffer
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 1.5);
      this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Subtle continuous Overclock Boost carrier hum
      this.boostOsc = this.ctx.createOscillator();
      this.boostOsc.type = 'sawtooth';
      this.boostOsc.frequency.value = 110;
      this.boostFilter = this.ctx.createBiquadFilter();
      this.boostFilter.type = 'bandpass';
      this.boostFilter.frequency.value = 340;
      this.boostFilter.Q.value = 2.4;
      this.boostGain = this.ctx.createGain();
      this.boostGain.gain.value = 0;
      this.boostOsc.connect(this.boostFilter);
      this.boostFilter.connect(this.boostGain);
      this.boostGain.connect(this.mixBus);
      this.boostOsc.start();
    }

    startLoop(zoneIndex) {
      this.init();
      this.activeZoneIndex = zoneIndex || 0;
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.running) return;

      this.running = true;
      this.stepIndex = 0;
      this.barIndex = 0;
      this.nextNoteTime = this.ctx.currentTime + 0.05;
      this.sonarEvents.length = 0;

      this.schedulerTimer = setInterval(() => this._scheduleAhead(), 25);
    }

    stopLoop() {
      this.running = false;
      if (this.schedulerTimer) {
        clearInterval(this.schedulerTimer);
        this.schedulerTimer = null;
      }
      if (this.boostGain && this.ctx) {
        this.boostGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }

    setZone(zoneIndex) {
      if (zoneIndex !== this.activeZoneIndex) {
        this.activeZoneIndex = zoneIndex;
        if (this.ctx && this.running) {
          this.playZoneTransition(zoneIndex);
        }
      }
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.68, this.ctx.currentTime, 0.03);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    updateBoostHum(isBoosting, thermalRatio, speedRatio) {
      if (!this.ctx || !this.boostGain) return;
      const now = this.ctx.currentTime;
      if (isBoosting && this.running) {
        this.boostGain.gain.setTargetAtTime(0.065, now, 0.06);
        this.boostOsc.frequency.setTargetAtTime(105 + thermalRatio * 95 + speedRatio * 20, now, 0.08);
        this.boostFilter.frequency.setTargetAtTime(320 + thermalRatio * 900, now, 0.08);
      } else {
        this.boostGain.gain.setTargetAtTime(0, now, 0.07);
      }
    }

    consumeSonarEvents() {
      if (!this.ctx || this.sonarEvents.length === 0) return [];
      const now = this.ctx.currentTime;
      const ready = [];
      while (this.sonarEvents.length > 0 && this.sonarEvents[0].time <= now + 0.015) {
        ready.push(this.sonarEvents.shift());
      }
      return ready;
    }

    _scheduleAhead() {
      if (!this.running || !this.ctx) return;
      const lookahead = 0.11;
      const zone = WaveformIO.Zones.ZONES[this.activeZoneIndex] || WaveformIO.Zones.ZONES[0];
      const sixteenthDur = 60 / zone.bpm / 4;

      // Guard against tab-backgrounding catch-up bursts
      if (this.nextNoteTime < this.ctx.currentTime - 0.35) {
        this.nextNoteTime = this.ctx.currentTime + 0.04;
      }

      while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
        this._scheduleStep(this.stepIndex, this.barIndex, this.nextNoteTime, zone, sixteenthDur);
        this.nextNoteTime += sixteenthDur;
        this.stepIndex++;
        if (this.stepIndex >= 16) {
          this.stepIndex = 0;
          this.barIndex = (this.barIndex + 1) % 8;
        }
      }
    }

    _scheduleStep(step, bar, time, zone, sixteenthDur) {
      const m2f = WaveformIO.Zones.midiToFreq;

      switch (zone.index) {
        case 0: // PAPER CUT: dry percussive noise clicks + staccato woodwind tones
          this._playPaperCutStep(step, bar, time, sixteenthDur, m2f);
          break;
        case 1: // TIGHT SQUEEZE: uptempo driving electronic bass + syncopated hits
          this._playTightSqueezeStep(step, bar, time, sixteenthDur, m2f);
          break;
        case 2: // IMMERSION: slow deep ocean low-frequency swells + sonar droplets
          this._playImmersionStep(step, bar, time, sixteenthDur, m2f);
          break;
        case 3: // LIGHTS OUT: dark pulse + rhythmic synth hits triggering sonar pulses
          this._playLightsOutStep(step, bar, time, sixteenthDur, m2f);
          break;
        case 4: // LIQUID COMPASS: layered harmonic chords + brass-inspired swells + arps
        default:
          this._playLiquidCompassStep(step, bar, time, sixteenthDur, m2f);
          break;
      }

      if (step % 4 === 0) {
        this.beatPulse = Math.max(this.beatPulse, 0.72);
      }
    }

    _playNoiseBurst(time, duration, filterType, freq, q, gainVal, sendDelay) {
      if (!this.noiseBuffer || !this.ctx) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, time);
      filter.Q.value = q;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(gainVal, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus);
      if (sendDelay) {
        gain.connect(this.delaySend);
      }

      src.start(time, Math.random() * 0.6, duration + 0.02);
      src.stop(time + duration + 0.03);
    }

    _playTone(time, freq, type, attack, decay, sustainGain, filterFreq, filterQ, sendDelay) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, time);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, time);
      filter.Q.value = filterQ || 1.2;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(sustainGain, time + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + attack + decay);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.mixBus);
      if (sendDelay) {
        gain.connect(this.delaySend);
      }

      osc.start(time);
      osc.stop(time + attack + decay + 0.03);
    }

    _playPaperCutStep(step, bar, time, sDur, m2f) {
      // Crisp percussive filtered noise clicks ("paper slices" / reed key-clicks)
      if (step % 2 === 0) {
        const isAccent = step === 0 || step === 6 || step === 12;
        this._playNoiseBurst(
          time,
          isAccent ? 0.045 : 0.025,
          'bandpass',
          isAccent ? 3600 : 5200,
          3.2,
          isAccent ? 0.16 : 0.075,
          false
        );
      }
      if (step === 4 || step === 12) {
        this._playNoiseBurst(time, 0.07, 'highpass', 2400, 1.4, 0.12, true);
      }

      // Minimalist bass pulse
      if (step === 0 || step === 8) {
        const root = bar % 2 === 0 ? 50 : 48; // D3 / C3
        this._playTone(time, m2f(root), 'triangle', 0.006, 0.22, 0.16, 480, 1.0, false);
      }

      // Staccato wind-like synth tones (bandpassed clarinet/oboe staccato)
      const pattern = [62, null, null, 69, null, null, 65, null, 67, null, null, 72, null, 69, null, 65];
      const note = pattern[step];
      if (note !== null) {
        const transpose = bar % 4 === 3 ? -2 : 0;
        const freq = m2f(note + transpose);
        // Breath transient + filtered triangle/square reed color
        this._playNoiseBurst(time, 0.018, 'bandpass', 2200, 2.5, 0.04, false);
        this._playTone(time, freq, 'square', 0.008, sDur * 1.1, 0.065, 1650, 2.4, true);
        this._playTone(time, freq, 'triangle', 0.008, sDur * 1.2, 0.085, 2200, 1.0, true);
      }
    }

    _playTightSqueezeStep(step, bar, time, sDur, m2f) {
      // Driving kick on quarter notes
      if (step % 4 === 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, time);
        osc.frequency.exponentialRampToValueAtTime(44, time + 0.11);
        g.gain.setValueAtTime(0.28, time);
        g.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
        osc.connect(g);
        g.connect(this.mixBus);
        osc.start(time);
        osc.stop(time + 0.16);
      }

      // Syncopated snappy hi-hats / clicks
      if (step % 2 === 1 || step === 10 || step === 14) {
        this._playNoiseBurst(time, 0.032, 'highpass', 6500, 1.0, step % 4 === 2 ? 0.11 : 0.06, false);
      }
      if (step === 4 || step === 12) {
        this._playNoiseBurst(time, 0.09, 'bandpass', 1800, 1.2, 0.15, true);
      }

      // Driving uptempo electronic bass pulse
      const bassSteps = [45, 45, 0, 45, 46, 0, 45, 0, 43, 45, 0, 48, 45, 0, 43, 46];
      const bassMidi = bassSteps[step];
      if (bassMidi > 0) {
        const offset = bar % 4 === 2 ? 3 : bar % 4 === 3 ? -2 : 0;
        this._playTone(time, m2f(bassMidi + offset), 'sawtooth', 0.004, sDur * 1.15, 0.16, 760, 4.2, false);
      }

      // Tight syncopated resonant stabs
      if (step === 3 || step === 7 || step === 10 || step === 14) {
        const stabPool = [69, 70, 73, 76, 72];
        const m = stabPool[(step + bar) % stabPool.length];
        this._playTone(time, m2f(m), 'sawtooth', 0.005, sDur * 0.9, 0.085, 2500, 5.0, true);
      }
    }

    _playImmersionStep(step, bar, time, sDur, m2f) {
      // Deep ocean low-frequency swells on bar downbeats
      if (step === 0) {
        const bassCycle = [38, 36, 34, 36]; // D2, C2, Bb1, C2
        const root = bassCycle[bar % bassCycle.length];
        const freq = m2f(root);

        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        osc1.type = 'sine';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, time);
        osc2.frequency.setValueAtTime(freq * 1.003, time);

        const filt = this.ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(110, time);
        filt.frequency.exponentialRampToValueAtTime(420, time + sDur * 7);
        filt.frequency.exponentialRampToValueAtTime(120, time + sDur * 15);
        filt.Q.value = 2.5;

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(0.24, time + sDur * 5);
        g.gain.exponentialRampToValueAtTime(0.0001, time + sDur * 15.5);

        osc1.connect(filt);
        osc2.connect(filt);
        filt.connect(g);
        g.connect(this.mixBus);
        osc1.start(time);
        osc2.start(time);
        osc1.stop(time + sDur * 16);
        osc2.stop(time + sDur * 16);

        // Deep underwater wind chord pad every 2 bars
        if (bar % 2 === 0) {
          const chord = bar % 4 === 0 ? [50, 57, 62, 64, 67] : [48, 55, 60, 62, 67];
          chord.forEach((m, idx) => {
            this._playTone(
              time + idx * 0.04,
              m2f(m),
              'triangle',
              sDur * 4.5,
              sDur * 18,
              0.042,
              1100,
              1.6,
              true
            );
          });
        }
      }

      // Gentle bioluminescent sonar droplets
      if (step === 6 || step === 11 || (bar % 2 === 1 && step === 14)) {
        const dropNotes = [74, 76, 79, 81, 72];
        const m = dropNotes[(step + bar) % dropNotes.length];
        this._playTone(time, m2f(m), 'sine', 0.01, 0.38, 0.07, 2600, 1.0, true);
      }
    }

    _playLightsOutStep(step, bar, time, sDur, m2f) {
      // Dark tense sub-pulse
      if (step === 0 || step === 8) {
        const root = bar % 2 === 0 ? 43 : 42; // G2 / F#2
        this._playTone(time, m2f(root - 12), 'sine', 0.008, sDur * 4.5, 0.24, 320, 1.0, false);
      }

      // Minimal high-voltage ticks
      if (step % 4 === 2) {
        this._playNoiseBurst(time, 0.02, 'bandpass', 7200, 4.0, 0.055, false);
      }

      // Rhythmic high-voltage synth hits that trigger expanding sonar light pulses!
      const hitPattern = bar % 2 === 0 ? [0, 6, 10] : [0, 4, 10, 13];
      if (hitPattern.includes(step)) {
        const isStrong = step === 0 || step === 10;
        const notes = [67, 70, 72, 73, 75, 79];
        const freq = m2f(notes[(step + bar * 3) % notes.length]);

        // Sharp electroacoustic high-voltage ping + sub impact
        this._playTone(time, freq, 'sawtooth', 0.004, isStrong ? 0.32 : 0.22, isStrong ? 0.12 : 0.085, 3400, 3.8, true);
        this._playTone(time, freq * 1.5, 'sine', 0.003, 0.26, isStrong ? 0.09 : 0.06, 4800, 1.2, true);
        this._playNoiseBurst(time, 0.04, 'bandpass', 4200, 2.2, 0.09, true);

        // Queue synchronized visual sonar pulse
        this.sonarEvents.push({
          time,
          intensity: isStrong ? 1.0 : 0.72
        });
        this.beatPulse = 1.0;
      }
    }

    _playLiquidCompassStep(step, bar, time, sDur, m2f) {
      // Energetic finale pulse
      if (step % 4 === 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, time);
        osc.frequency.exponentialRampToValueAtTime(48, time + 0.11);
        g.gain.setValueAtTime(0.24, time);
        g.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
        osc.connect(g);
        g.connect(this.mixBus);
        osc.start(time);
        osc.stop(time + 0.15);
      }

      if (step % 2 === 1) {
        this._playNoiseBurst(time, 0.028, 'highpass', 7000, 1.0, 0.06, false);
      }
      if (step === 4 || step === 12) {
        this._playNoiseBurst(time, 0.08, 'bandpass', 2100, 1.4, 0.12, true);
      }

      // Fluid undulating arpeggiated currents (Lydian waves)
      const arpSeq = [60, 64, 67, 71, 74, 71, 67, 64, 62, 66, 69, 72, 76, 72, 69, 66];
      const arpMidi = arpSeq[step] + (bar % 4 >= 2 ? 2 : 0);
      this._playTone(time, m2f(arpMidi), 'triangle', 0.005, sDur * 1.4, 0.065, 2800, 1.5, true);

      // Layered harmonic wind chords & brass-inspired synth swells
      if (step === 0) {
        const prog = [
          [48, 55, 60, 64, 67, 71], // Cmaj7
          [50, 57, 62, 66, 69, 74], // Dmaj/add9 feel
          [52, 59, 64, 67, 71, 76], // Em9
          [47, 54, 59, 62, 66, 71]  // Bm7
        ];
        const chord = prog[bar % prog.length];

        // Warm layered harmonic pad
        chord.forEach((m) => {
          this._playTone(time, m2f(m), 'triangle', 0.18, sDur * 15, 0.036, 1900, 1.0, true);
        });

        // High-speed brass-inspired synth swell (sawtooth pair + resonant filter bloom)
        const leadMidi = chord[chord.length - 1] - 12;
        const brassFreq = m2f(leadMidi);
        const oscA = this.ctx.createOscillator();
        const oscB = this.ctx.createOscillator();
        oscA.type = 'sawtooth';
        oscB.type = 'sawtooth';
        oscA.frequency.setValueAtTime(brassFreq * 0.997, time);
        oscB.frequency.setValueAtTime(brassFreq * 1.003, time);

        const filt = this.ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(340, time);
        filt.frequency.exponentialRampToValueAtTime(3200, time + sDur * 5);
        filt.frequency.exponentialRampToValueAtTime(900, time + sDur * 14);
        filt.Q.value = 2.6;

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(0.095, time + sDur * 3.5);
        g.gain.exponentialRampToValueAtTime(0.0001, time + sDur * 14.5);

        oscA.connect(filt);
        oscB.connect(filt);
        filt.connect(g);
        g.connect(this.mixBus);
        g.connect(this.delaySend);

        oscA.start(time);
        oscB.start(time);
        oscA.stop(time + sDur * 15);
        oscB.stop(time + sDur * 15);
      }
    }

    // ========================
    // Procedural SFX
    // ========================
    playOrbPickup(pitchHint) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const zone = WaveformIO.Zones.ZONES[this.activeZoneIndex] || WaveformIO.Zones.ZONES[0];
      const scale = zone.scaleMidi;
      const midi = scale[Math.abs(Math.floor(pitchHint || 0)) % scale.length] + 12;
      const freq = WaveformIO.Zones.midiToFreq(midi);
      this._playTone(now, freq, 'sine', 0.004, 0.17, 0.12, 4200, 1.0, true);
      this._playTone(now, freq * 2, 'triangle', 0.004, 0.11, 0.045, 5000, 1.0, false);
    }

    playNotePickup() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const zone = WaveformIO.Zones.ZONES[this.activeZoneIndex] || WaveformIO.Zones.ZONES[0];
      const scale = zone.scaleMidi;
      const base = scale[Math.floor(Math.random() * (scale.length - 2))];
      const f1 = WaveformIO.Zones.midiToFreq(base + 12);
      const f2 = WaveformIO.Zones.midiToFreq(base + 19);
      this._playTone(now, f1, 'triangle', 0.006, 0.28, 0.14, 3800, 1.4, true);
      this._playTone(now + 0.055, f2, 'sine', 0.006, 0.34, 0.15, 4800, 1.0, true);
    }

    playHazardHit(kind) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;

      if (kind === 'clipping') {
        if (now - this._lastClipSoundTime < 0.18) return;
        this._lastClipSoundTime = now;
        this._playNoiseBurst(now, 0.09, 'bandpass', 1900, 3.0, 0.14, false);
        this._playTone(now, 92, 'sawtooth', 0.002, 0.11, 0.12, 950, 4.0, false);
        return;
      }

      // Latency Spike or Packet Loss punch
      const osc = this.ctx.createOscillator();
      osc.type = kind === 'packet' ? 'square' : 'sawtooth';
      osc.frequency.setValueAtTime(kind === 'packet' ? 320 : 210, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

      osc.connect(g);
      g.connect(this.mixBus);
      osc.start(now);
      osc.stop(now + 0.25);

      this._playNoiseBurst(now, 0.14, 'bandpass', 1400, 1.8, 0.2, true);
    }

    playThermalThrottle() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.35);

      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 1400;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

      osc.connect(filt);
      filt.connect(g);
      g.connect(this.mixBus);
      osc.start(now);
      osc.stop(now + 0.4);

      this._playNoiseBurst(now, 0.24, 'bandpass', 2400, 2.5, 0.12, false);
    }

    playZoneTransition(zoneIndex) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const zone = WaveformIO.Zones.ZONES[zoneIndex] || WaveformIO.Zones.ZONES[0];
      const f1 = WaveformIO.Zones.midiToFreq(zone.scaleMidi[0]);
      const f2 = WaveformIO.Zones.midiToFreq(zone.scaleMidi[2]);
      const f3 = WaveformIO.Zones.midiToFreq(zone.scaleMidi[4]);
      this._playTone(now, f1, 'triangle', 0.04, 0.75, 0.12, 2200, 1.2, true);
      this._playTone(now + 0.07, f2, 'triangle', 0.04, 0.75, 0.11, 2600, 1.2, true);
      this._playTone(now + 0.14, f3, 'sine', 0.04, 0.85, 0.12, 3400, 1.0, true);
    }

    playGameOver() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      [330, 247, 165].forEach((freq, i) => {
        this._playTone(now + i * 0.11, freq, 'sawtooth', 0.01, 0.38, 0.13, 1200, 2.2, true);
      });
    }

    // ========================
    // AnalyserNode Telemetry
    // ========================
    sampleTelemetry(dt) {
      this.beatPulse = Math.max(0, this.beatPulse - dt * 2.8);

      if (this.analyser && this.running && this.ctx && this.ctx.state === 'running') {
        this.analyser.getByteFrequencyData(this.freqData);
        this.analyser.getByteTimeDomainData(this.timeData);

        const n = this.freqData.length;
        let bassSum = 0;
        let midSum = 0;
        let highSum = 0;
        const bassEnd = Math.max(4, Math.floor(n * 0.12));
        const midEnd = Math.max(bassEnd + 4, Math.floor(n * 0.48));

        for (let i = 0; i < n; i++) {
          const val = this.freqData[i] / 255;
          if (i < bassEnd) bassSum += val;
          else if (i < midEnd) midSum += val;
          else highSum += val;
        }

        const targetBass = bassSum / bassEnd;
        const targetMid = midSum / (midEnd - bassEnd);
        const targetHigh = highSum / Math.max(1, n - midEnd);

        const smooth = Math.min(1, dt * 16);
        this.bass += (targetBass - this.bass) * smooth;
        this.mid += (targetMid - this.mid) * smooth;
        this.high += (targetHigh - this.high) * smooth;
        this.overall = this.bass * 0.48 + this.mid * 0.34 + this.high * 0.18;

        // 12 compact spectrum bands for HUD
        const step = Math.max(1, Math.floor((n * 0.72) / 12));
        for (let b = 0; b < 12; b++) {
          let s = 0;
          for (let k = 0; k < step; k++) {
            s += this.freqData[Math.min(n - 1, b * step + k)] / 255;
          }
          this.spectrumBins[b] = s / step;
        }

        // Downsampled time-domain waveform (-1..1)
        const tLen = this.timeData.length;
        const outLen = this.waveSamples.length;
        for (let i = 0; i < outLen; i++) {
          const idx = Math.floor((i / outLen) * tLen);
          this.waveSamples[i] = (this.timeData[idx] - 128) / 128;
        }
      } else {
        // Gentle ambient synthesis fallback for start screen preview
        this._fallbackPhase += dt * 3.2;
        this.bass = 0.22 + 0.12 * Math.sin(this._fallbackPhase * 1.4);
        this.mid = 0.18 + 0.10 * Math.cos(this._fallbackPhase * 2.1);
        this.high = 0.12 + 0.08 * Math.sin(this._fallbackPhase * 3.3);
        this.overall = (this.bass + this.mid + this.high) / 3;

        for (let b = 0; b < 12; b++) {
          this.spectrumBins[b] = Math.max(
            0.08,
            0.35 + 0.28 * Math.sin(this._fallbackPhase * 1.8 + b * 0.65)
          );
        }
        for (let i = 0; i < this.waveSamples.length; i++) {
          const x = (i / this.waveSamples.length) * Math.PI * 4;
          this.waveSamples[i] =
            0.22 * Math.sin(x + this._fallbackPhase * 2.0) +
            0.10 * Math.sin(x * 2.5 - this._fallbackPhase * 3.1);
        }
      }
    }
  }

  WaveformIO.AudioEngine = ProceduralAudioEngine;
})(window);
