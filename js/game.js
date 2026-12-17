(function (global) {
  'use strict';

  const WaveformIO = (global.WaveformIO = global.WaveformIO || {});
  const { ZONES, getZoneIndexForScore, createInterpolatedTheme } = WaveformIO.Zones;
  const {
    BOT_PROFILES,
    distToSegmentSq,
    pointInRotatedBox,
    getOceanCurrent,
    WaveEntity,
    createOrb,
    createHazard,
    getLatencySegments,
    updateBotAI
  } = WaveformIO.Entities;

  class WaveformGame {
    constructor() {
      this.canvas = document.getElementById('gameCanvas');
      this.renderer = new WaveformIO.GameRenderer(this.canvas);
      this.audio = new WaveformIO.AudioEngine();

      // DOM elements
      this.hudEl = document.getElementById('hud');
      this.startOverlay = document.getElementById('startOverlay');
      this.gameOverOverlay = document.getElementById('gameOverOverlay');
      this.zoneSelectorEl = document.getElementById('zoneSelector');

      this.hudScore = document.getElementById('hudScore');
      this.hudFps = document.getElementById('hudFps');
      this.hudIntegrityBar = document.getElementById('hudIntegrityBar');
      this.hudIntegrityText = document.getElementById('hudIntegrityText');
      this.hudCpuBar = document.getElementById('hudCpuBar');
      this.hudCpuText = document.getElementById('hudCpuText');
      this.hudThermalBar = document.getElementById('hudThermalBar');
      this.hudThermalText = document.getElementById('hudThermalText');
      this.hudThrottleTag = document.getElementById('hudThrottleTag');
      this.hudLength = document.getElementById('hudLength');
      this.hudZoneIndex = document.getElementById('hudZoneIndex');
      this.hudZoneName = document.getElementById('hudZoneName');
      this.hudZoneNext = document.getElementById('hudZoneNext');
      this.hudZoneBar = document.getElementById('hudZoneBar');
      this.leaderboardList = document.getElementById('leaderboardList');
      this.spectrumBars = Array.from(document.querySelectorAll('#miniSpectrum span'));

      this.zoneBanner = document.getElementById('zoneBanner');
      this.zoneBannerKicker = document.getElementById('zoneBannerKicker');
      this.zoneBannerTitle = document.getElementById('zoneBannerTitle');
      this.zoneBannerSub = document.getElementById('zoneBannerSub');

      this.muteBtn = document.getElementById('muteBtn');
      this.muteIcon = document.getElementById('muteIcon');
      this.muteLabel = document.getElementById('muteLabel');
      this.startMuteBtn = document.getElementById('startMuteBtn');
      this.startMuteLabel = document.getElementById('startMuteLabel');

      this.goScore = document.getElementById('goScore');
      this.goPeakZone = document.getElementById('goPeakZone');
      this.goMaxCpu = document.getElementById('goMaxCpu');
      this.goExtra = document.getElementById('goExtra');
      this.gameOverCause = document.getElementById('gameOverCause');

      // Game State
      this.mode = 'menu'; // 'menu' | 'playing' | 'gameover'
      this.selectedStartZone = 0;
      this.currentZoneIndex = 0;
      this.fromZoneIndex = 0;
      this.toZoneIndex = 0;
      this.themeTransition = 1;
      this.currentTheme = createInterpolatedTheme(ZONES[0], ZONES[0], 1);

      this.player = null;
      this.bots = [];
      this.orbs = [];
      this.hazards = [];
      this.particles = [];
      this.floatingTexts = [];
      this.sonarPulses = [];

      this.camera = { x: 0, y: 0, shakeMag: 0, shakeX: 0, shakeY: 0 };
      this.time = 0;
      this.runTime = 0;
      this.peakZoneIndex = 0;
      this.peakLength = 18;
      this.cpuLoad = 18;
      this.maxCpuLoad = 18;
      this.lastDamageCause = 'Hazard collision';

      // Input state
      this.keys = new Set();
      this.mouse = { x: this.renderer.width * 0.65, y: this.renderer.height * 0.5, active: false, down: false };
      this.inputMode = 'mouse';

      // Timing & UI throttling
      this.lastFrameTs = performance.now();
      this.fpsSmoothed = 60;
      this._fpsTimer = 0;
      this._lbTimer = 0;
      this._bannerTimer = 0;
      this._fallbackSonarTimer = 0;

      this._buildZoneSelector();
      this._bindEvents();
      this._applyThemeToDOM(ZONES[0]);
      this._initPreviewEntities();
      this._loop(this.lastFrameTs);
    }

    _buildZoneSelector() {
      this.zoneSelectorEl.innerHTML = '';
      ZONES.forEach((zone, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'zone-card' + (idx === this.selectedStartZone ? ' active' : '');
        btn.style.setProperty('--zone-accent', zone.accent);
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', idx === this.selectedStartZone ? 'true' : 'false');
        btn.innerHTML = `
          <span class="zone-card-num">${zone.code}</span>
          <span class="zone-card-name">${zone.name}</span>
          <span class="zone-card-pts">${zone.minScore}+ pts</span>
        `;
        btn.addEventListener('click', () => {
          this.selectStartZone(idx);
        });
        this.zoneSelectorEl.appendChild(btn);
      });
    }

    selectStartZone(idx) {
      this.selectedStartZone = idx;
      const cards = this.zoneSelectorEl.querySelectorAll('.zone-card');
      cards.forEach((c, i) => {
        c.classList.toggle('active', i === idx);
        c.setAttribute('aria-checked', i === idx ? 'true' : 'false');
      });
      this._transitionToZone(idx, false);
      this._applyThemeToDOM(ZONES[idx]);
      if (this.mode === 'menu') {
        this._initPreviewEntities();
      }
    }

    _bindEvents() {
      global.addEventListener('resize', () => this.renderer.resize());

      this.canvas.addEventListener('pointermove', (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const nx = e.clientX - rect.left;
        const ny = e.clientY - rect.top;
        if (Math.hypot(nx - this.mouse.x, ny - this.mouse.y) > 2) {
          this.inputMode = 'mouse';
        }
        this.mouse.x = nx;
        this.mouse.y = ny;
        this.mouse.active = true;
      });

      this.canvas.addEventListener('pointerdown', (e) => {
        if (e.button === 0 || e.pointerType === 'touch') {
          this.mouse.down = true;
          this.mouse.active = true;
          const rect = this.canvas.getBoundingClientRect();
          this.mouse.x = e.clientX - rect.left;
          this.mouse.y = e.clientY - rect.top;
          this.inputMode = 'mouse';
        }
      });

      this.canvas.addEventListener('contextmenu', (e) => {
        e.preventDefault();
      });

      global.addEventListener('pointerup', () => {
        this.mouse.down = false;
      });

      global.addEventListener('keydown', (e) => {
        const code = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
          if (this.mode === 'playing') e.preventDefault();
        }
        this.keys.add(code);

        if (
          code === 'ArrowUp' || code === 'ArrowDown' ||
          code === 'ArrowLeft' || code === 'ArrowRight' ||
          code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD'
        ) {
          this.inputMode = 'keyboard';
        }

        if (code === 'KeyM') {
          this.toggleMute();
        }

        if (this.mode === 'gameover' && (code === 'KeyR' || code === 'Enter')) {
          this.startNewGame();
        } else if (this.mode === 'menu' && code === 'Enter') {
          this.startNewGame();
        }
      });

      global.addEventListener('keyup', (e) => {
        this.keys.delete(e.code);
      });

      global.addEventListener('blur', () => {
        this.keys.clear();
        this.mouse.down = false;
      });

      document.getElementById('playBtn').addEventListener('click', () => this.startNewGame());
      document.getElementById('restartBtn').addEventListener('click', () => this.startNewGame());
      document.getElementById('menuBtn').addEventListener('click', () => this.returnToMenu());

      this.muteBtn.addEventListener('click', () => this.toggleMute());
      this.startMuteBtn.addEventListener('click', () => this.toggleMute());
    }

    toggleMute() {
      const muted = this.audio.toggleMute();
      this.muteBtn.classList.toggle('muted', muted);
      this.muteIcon.textContent = muted ? '🔇' : '🔊';
      this.muteLabel.textContent = muted ? 'MUTED' : 'AUDIO ON';
      this.startMuteLabel.textContent = muted ? 'AUDIO: MUTED' : 'AUDIO: ENABLED';
    }

    _initPreviewEntities() {
      const zone = ZONES[this.selectedStartZone];
      this.player = null;
      this.bots = [];
      this.orbs = [];
      this.hazards = [];
      this.particles = [];
      this.floatingTexts = [];
      this.sonarPulses = [];
      this.camera.x = 0;
      this.camera.y = 0;

      for (let i = 0; i < 65; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 80 + Math.random() * 950;
        this.orbs.push(createOrb(Math.cos(a) * d, Math.sin(a) * d, zone));
      }
      for (let i = 0; i < 4; i++) {
        const profile = BOT_PROFILES[i];
        const a = (i / 4) * Math.PI * 2;
        this.bots.push(
          new WaveEntity({
            id: `preview-${i}`,
            name: profile.name,
            color: profile.color,
            accent: profile.accent,
            x: Math.cos(a) * 280,
            y: Math.sin(a) * 220,
            angle: a + 1.2,
            score: 80 + i * 40
          })
        );
      }
    }

    startNewGame() {
      const startZone = ZONES[this.selectedStartZone];

      this.mode = 'playing';
      this.startOverlay.classList.add('hidden');
      this.gameOverOverlay.classList.add('hidden');
      this.hudEl.classList.remove('hidden');

      this.currentZoneIndex = this.selectedStartZone;
      this.fromZoneIndex = this.selectedStartZone;
      this.toZoneIndex = this.selectedStartZone;
      this.themeTransition = 1;
      this.currentTheme = createInterpolatedTheme(startZone, startZone, 1);
      this._applyThemeToDOM(startZone);

      this.runTime = 0;
      this.peakZoneIndex = this.selectedStartZone;
      this.cpuLoad = 18;
      this.maxCpuLoad = 18;
      this.lastDamageCause = 'Signal integrity exhausted';

      this.player = new WaveEntity({
        id: 'player',
        name: 'YOU // WAVE',
        isPlayer: true,
        color: startZone.playerGlow,
        accent: startZone.accentSecondary,
        x: 0,
        y: 0,
        angle: 0,
        score: startZone.minScore
      });
      this.peakLength = this.player.getTargetLength();

      this.camera.x = 0;
      this.camera.y = 0;
      this.camera.shakeMag = 0;

      // Spawn 8 AI Bot Waveforms around the player's score tier
      this.bots = BOT_PROFILES.map((prof, idx) => {
        const angle = (idx / BOT_PROFILES.length) * Math.PI * 2 + 0.3;
        const dist = 420 + Math.random() * 820;
        const botScore = Math.max(
          25,
          startZone.minScore + Math.floor((Math.random() - 0.35) * 340) + idx * 35
        );
        return new WaveEntity({
          id: `bot-${idx}`,
          name: prof.name,
          isPlayer: false,
          color: prof.color,
          accent: prof.accent,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          angle: Math.random() * Math.PI * 2,
          score: botScore
        });
      });

      this.orbs = [];
      this.hazards = [];
      this.particles = [];
      this.floatingTexts = [];
      this.sonarPulses = [];

      // Initial orbs
      for (let i = 0; i < 115; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 140 + Math.random() * 1750;
        this.orbs.push(createOrb(Math.cos(a) * d, Math.sin(a) * d, startZone));
      }

      // Initial hazards safely away from player spawn
      const targetHazards = Math.round(24 * startZone.hazardDensity);
      for (let i = 0; i < targetHazards; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 420 + Math.random() * 1450;
        this.hazards.push(createHazard(Math.cos(a) * d, Math.sin(a) * d, startZone));
      }

      this.audio.startLoop(this.selectedStartZone);
      this.audio.setZone(this.selectedStartZone);
      this._showZoneBanner(startZone);
      this._updateLeaderboard();
      this._updateHUD();
    }

    returnToMenu() {
      this.mode = 'menu';
      this.audio.stopLoop();
      this.hudEl.classList.add('hidden');
      this.gameOverOverlay.classList.add('hidden');
      this.startOverlay.classList.remove('hidden');
      this._initPreviewEntities();
    }

    _triggerGameOver() {
      this.mode = 'gameover';
      this.audio.playGameOver();
      this.audio.updateBoostHum(false, 0, 0);
      this.audio.stopLoop();

      this.hudEl.classList.add('hidden');
      this.gameOverOverlay.classList.remove('hidden');

      const peakZone = ZONES[this.peakZoneIndex];
      this.goScore.textContent = `${Math.floor(this.player.score).toLocaleString()} PTS`;
      this.goPeakZone.textContent = `${peakZone.code} • ${peakZone.name}`;
      this.goMaxCpu.textContent = `${Math.round(this.maxCpuLoad)}%`;
      this.goExtra.textContent = `${this.peakLength} / ${Math.round(this.runTime)}s`;
      this.gameOverCause.textContent = this.lastDamageCause;
    }

    _transitionToZone(newIdx, notifyAudio) {
      if (newIdx === this.toZoneIndex) return;
      this.fromZoneIndex = this.currentZoneIndex;
      this.toZoneIndex = newIdx;
      this.currentZoneIndex = newIdx;
      this.themeTransition = 0;

      const zone = ZONES[newIdx];
      this._applyThemeToDOM(zone);

      if (notifyAudio) {
        this.audio.setZone(newIdx);
        this._showZoneBanner(zone);
      }
      if (newIdx > this.peakZoneIndex) {
        this.peakZoneIndex = newIdx;
      }
    }

    _applyThemeToDOM(zone) {
      document.body.classList.toggle('theme-light', !!zone.isLight);
      document.body.classList.toggle('theme-dark', !zone.isLight);
      const root = document.documentElement;
      root.style.setProperty('--hud-accent', zone.accent);
      root.style.setProperty('--hud-accent-2', zone.accentSecondary);
    }

    _showZoneBanner(zone) {
      this.zoneBannerKicker.textContent = `ZONE ${zone.code.slice(1)} • ${zone.bpm} BPM`;
      this.zoneBannerTitle.textContent = zone.name.toUpperCase();
      this.zoneBannerSub.textContent = zone.subtitle;
      this.zoneBanner.classList.remove('hidden');
      this._bannerTimer = 3.2;
    }

    _spawnBurst(x, y, color, count, speed) {
      for (let i = 0; i < count; i++) {
        if (this.particles.length >= 260) break;
        const a = Math.random() * Math.PI * 2;
        const sp = speed * (0.35 + Math.random() * 0.85);
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          size: 2.2 + Math.random() * 3.2,
          life: 0.38 + Math.random() * 0.32,
          maxLife: 0.7,
          color
        });
      }
    }

    _addFloatingText(x, y, text, color) {
      if (this.floatingTexts.length > 28) this.floatingTexts.shift();
      this.floatingTexts.push({
        x,
        y,
        text,
        color,
        life: 0.95,
        maxLife: 0.95
      });
    }

    _spawnSonarPulse(x, y, intensity, color) {
      this.sonarPulses.push({
        x,
        y,
        radius: 18,
        maxRadius: 960,
        speed: 820,
        intensity: intensity || 0.9,
        color: color || ZONES[3].accent
      });
    }

    _loop(now) {
      const rawDt = (now - this.lastFrameTs) / 1000;
      this.lastFrameTs = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.time += dt;
      const instantFps = 1 / dt;
      this.fpsSmoothed += (instantFps - this.fpsSmoothed) * 0.1;

      // Update live AnalyserNode telemetry
      this.audio.sampleTelemetry(dt);

      // Smoothly interpolate active zone visual theme
      if (this.themeTransition < 1) {
        this.themeTransition = Math.min(1, this.themeTransition + dt / 1.6);
        this.currentTheme = createInterpolatedTheme(
          ZONES[this.fromZoneIndex],
          ZONES[this.toZoneIndex],
          this.themeTransition
        );
      } else {
        const z = ZONES[this.currentZoneIndex];
        this.currentTheme = createInterpolatedTheme(z, z, 1);
      }

      if (this.mode === 'playing') {
        this._updatePlaying(dt);
      } else {
        this._updateMenuPreview(dt);
      }

      this.renderer.render({
        theme: this.currentTheme,
        audio: this.audio,
        camera: this.camera,
        time: this.time,
        player: this.player,
        bots: this.bots,
        orbs: this.orbs,
        hazards: this.hazards,
        particles: this.particles,
        floatingTexts: this.floatingTexts,
        sonarPulses: this.sonarPulses
      });

      requestAnimationFrame((ts) => this._loop(ts));
    }

    _updateMenuPreview(dt) {
      this.camera.x += 45 * dt;
      this.camera.y += Math.sin(this.time * 0.4) * 24 * dt;

      const dummyCenter = { x: this.camera.x, y: this.camera.y };
      const zone = ZONES[this.selectedStartZone];

      for (let i = 0; i < this.bots.length; i++) {
        const bot = this.bots[i];
        updateBotAI(bot, this.orbs, this.hazards, dummyCenter, this.time, dt);
        const cur = getOceanCurrent(bot.x, bot.y, this.time, this.currentTheme.currentStrength);
        bot.stepPhysics(dt, cur.vx, cur.vy);
      }

      // Recycle orbs around preview camera
      for (let i = 0; i < this.orbs.length; i++) {
        const o = this.orbs[i];
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        if (Math.hypot(o.x - this.camera.x, o.y - this.camera.y) > 1100) {
          const a = Math.random() * Math.PI * 2;
          const d = 550 + Math.random() * 450;
          Object.assign(o, createOrb(this.camera.x + Math.cos(a) * d, this.camera.y + Math.sin(a) * d, zone));
        }
      }
    }

    _updatePlaying(dt) {
      this.runTime += dt;
      const player = this.player;
      const activeZone = ZONES[this.currentZoneIndex];

      // 1. Handle Player Steering & Overclock Boost Input
      if (this.inputMode === 'keyboard') {
        let kx = 0;
        let ky = 0;
        if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) ky -= 1;
        if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) ky += 1;
        if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) kx -= 1;
        if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) kx += 1;
        if (kx !== 0 || ky !== 0) {
          player.targetAngle = Math.atan2(ky, kx);
        }
      } else if (this.mouse.active) {
        const viewLeft = this.camera.x - this.renderer.width * 0.5;
        const viewTop = this.camera.y - this.renderer.height * 0.5;
        const pxScreen = player.x - viewLeft;
        const pyScreen = player.y - viewTop;
        const dx = this.mouse.x - pxScreen;
        const dy = this.mouse.y - pyScreen;
        if (Math.hypot(dx, dy) > 8) {
          player.targetAngle = Math.atan2(dy, dx);
        }
      }

      const wantBoost = this.mouse.down || this.keys.has('Space') || this.keys.has('ShiftLeft');
      player.isBoosting = wantBoost && player.throttleTimer <= 0;

      // 2. Step Player with Ocean Currents
      const pCur = getOceanCurrent(player.x, player.y, this.time, this.currentTheme.currentStrength);
      const justThrottled = player.stepPhysics(dt, pCur.vx, pCur.vy);
      if (justThrottled) {
        this.audio.playThermalThrottle();
        this._addFloatingText(player.x, player.y - 24, 'THERMAL THROTTLE!', '#FF4764');
        this.camera.shakeMag = Math.max(this.camera.shakeMag, 8);
      }

      this.audio.updateBoostHum(
        player.isBoosting,
        player.thermalLoad / 100,
        (player.speed - player.baseSpeed) / (player.boostSpeed - player.baseSpeed)
      );

      // Boost exhaust particles
      if (player.isBoosting && Math.random() < 0.7) {
        this._spawnBurst(
          player.x - Math.cos(player.angle) * 12,
          player.y - Math.sin(player.angle) * 12,
          this.currentTheme.accentSecondary,
          1,
          85
        );
      }

      this.peakLength = Math.max(this.peakLength, player.trail.length);

      // 3. Smooth Camera Tracking + Screen Shake Decay
      const leadDist = player.isBoosting ? 72 : 42;
      const targetCamX = player.x + Math.cos(player.angle) * leadDist;
      const targetCamY = player.y + Math.sin(player.angle) * leadDist;
      const camFollow = Math.min(1, dt * 7.5);
      this.camera.x += (targetCamX - this.camera.x) * camFollow;
      this.camera.y += (targetCamY - this.camera.y) * camFollow;

      if (this.camera.shakeMag > 0.1) {
        this.camera.shakeX = (Math.random() - 0.5) * 2 * this.camera.shakeMag;
        this.camera.shakeY = (Math.random() - 0.5) * 2 * this.camera.shakeMag;
        this.camera.shakeMag *= Math.pow(0.04, dt);
      } else {
        this.camera.shakeMag = 0;
        this.camera.shakeX = 0;
        this.camera.shakeY = 0;
      }

      // 4. Lights Out Synchronized Sonar Pulses
      const sonarEvents = this.audio.consumeSonarEvents();
      for (let i = 0; i < sonarEvents.length; i++) {
        const ev = sonarEvents[i];
        this._spawnSonarPulse(
          player.x + Math.cos(player.angle) * 80,
          player.y + Math.sin(player.angle) * 80,
          ev.intensity,
          ZONES[3].accent
        );
      }
      if (this.currentTheme.darknessLevel > 0.2 && !this.audio.ctx) {
        this._fallbackSonarTimer += dt;
        if (this._fallbackSonarTimer >= 1.35) {
          this._fallbackSonarTimer = 0;
          this._spawnSonarPulse(player.x, player.y, 0.9, ZONES[3].accent);
        }
      }
      for (let i = this.sonarPulses.length - 1; i >= 0; i--) {
        const sp = this.sonarPulses[i];
        sp.radius += sp.speed * dt;
        if (sp.radius >= sp.maxRadius) {
          this.sonarPulses.splice(i, 1);
        }
      }

      // 5. Update Collectibles & Streaming Recycle
      for (let i = 0; i < this.orbs.length; i++) {
        const orb = this.orbs[i];
        const oCur = getOceanCurrent(orb.x, orb.y, this.time, this.currentTheme.currentStrength * 0.45);
        orb.x += (orb.vx + oCur.vx) * dt;
        orb.y += (orb.vy + oCur.vy) * dt;

        // Recycle distant orbs ahead of player travel vector
        const dist = Math.hypot(orb.x - player.x, orb.y - player.y);
        if (dist > 2200) {
          const spawnAngle = player.angle + (Math.random() - 0.5) * Math.PI * 1.45;
          const spawnDist = 900 + Math.random() * 1100;
          Object.assign(
            orb,
            createOrb(
              player.x + Math.cos(spawnAngle) * spawnDist,
              player.y + Math.sin(spawnAngle) * spawnDist,
              activeZone
            )
          );
          continue;
        }

        // Player collection
        if (dist <= player.headRadius + orb.radius + 9) {
          player.score += orb.value;
          player.integrity = Math.min(100, player.integrity + (orb.kind === 'note' ? 6 : 1.8));
          if (orb.kind === 'note') {
            player.thermalLoad = Math.max(0, player.thermalLoad - 12);
            this.audio.playNotePickup();
            this._addFloatingText(orb.x, orb.y - 14, `♪ +${orb.value}`, orb.color);
          } else {
            this.audio.playOrbPickup(orb.x * 0.02 + orb.value);
            this._addFloatingText(orb.x, orb.y - 12, `+${orb.value}`, orb.color);
          }
          this._spawnBurst(orb.x, orb.y, orb.color, orb.kind === 'note' ? 16 : 9, orb.kind === 'note' ? 190 : 130);

          // Respawn collected orb away from player
          const a = player.angle + (Math.random() - 0.5) * Math.PI * 1.7;
          const d = 750 + Math.random() * 1200;
          Object.assign(
            orb,
            createOrb(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d, activeZone)
          );
        }
      }

      // 6. Update Hazards & Check Player Collisions
      const desiredHazardCount = Math.round(24 * activeZone.hazardDensity);
      while (this.hazards.length < desiredHazardCount) {
        const a = player.angle + (Math.random() - 0.5) * Math.PI * 1.5;
        const d = 780 + Math.random() * 1150;
        this.hazards.push(
          createHazard(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d, activeZone, player.angle)
        );
      }

      let touchingClipping = false;
      for (let i = 0; i < this.hazards.length; i++) {
        const h = this.hazards[i];
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        if (h.angularVel) h.angle += h.angularVel * dt;

        const dist = Math.hypot(h.x - player.x, h.y - player.y);
        if (dist > 2350) {
          const a = player.angle + (Math.random() - 0.5) * Math.PI * 1.4;
          const d = 880 + Math.random() * 1150;
          this.hazards[i] = createHazard(
            player.x + Math.cos(a) * d,
            player.y + Math.sin(a) * d,
            activeZone,
            player.angle
          );
          continue;
        }

        if (h.type === 'latency_spike') {
          if (player.invulnTimer <= 0 && dist < h.length + 120) {
            const segs = getLatencySegments(h, this.time);
            for (let s = 0; s < segs.length; s++) {
              const seg = segs[s];
              const hit = distToSegmentSq(player.x, player.y, seg.x1, seg.y1, seg.x2, seg.y2);
              const hitR = h.thickness + player.headRadius;
              if (hit.distSq <= hitR * hitR) {
                this._damagePlayer(28, 'Latency Spike wall impact', 'latency', this.currentTheme.hazardRed);
                break;
              }
            }
          }
        } else if (h.type === 'signal_clipping') {
          if (dist <= h.radius + player.headRadius * 0.5) {
            touchingClipping = true;
            player.score = Math.max(0, player.score - 48 * dt);
            player.integrity -= 11 * dt;
            player.clipFlash = 0.45;
            this.lastDamageCause = 'Signal Clipping static distortion overload';
            this.audio.playHazardHit('clipping');
            if (Math.random() < 0.45) {
              this._spawnBurst(player.x, player.y, this.currentTheme.clipColor, 2, 120);
            }
          }
        } else if (h.type === 'packet_loss') {
          if (
            player.invulnTimer <= 0 &&
            pointInRotatedBox(
              player.x,
              player.y,
              h.x,
              h.y,
              h.width * 0.5,
              h.height * 0.5,
              h.angle,
              player.headRadius * 0.7
            )
          ) {
            player.score = Math.max(0, player.score - 15);
            player.dropoutTimer = 0.85;
            this._damagePlayer(22, 'Packet Loss void dropout', 'packet', this.currentTheme.packetColor);
          }
        }
      }

      if (touchingClipping && Math.random() < 0.08) {
        this._addFloatingText(player.x, player.y - 22, 'CLIPPING -SCORE', this.currentTheme.clipColor);
      }

      // Check player survival
      if (player.integrity <= 0) {
        player.integrity = 0;
        this._updateHUD();
        this._triggerGameOver();
        return;
      }

      // 7. Update 8 AI Bot Waveforms
      for (let i = 0; i < this.bots.length; i++) {
        const bot = this.bots[i];
        updateBotAI(bot, this.orbs, this.hazards, player, this.time, dt);
        const bCur = getOceanCurrent(bot.x, bot.y, this.time, this.currentTheme.currentStrength);
        bot.stepPhysics(dt, bCur.vx, bCur.vy);

        // Bot orb collection
        for (let k = 0; k < this.orbs.length; k++) {
          const orb = this.orbs[k];
          if (Math.hypot(orb.x - bot.x, orb.y - bot.y) <= bot.headRadius + orb.radius + 6) {
            bot.score += orb.value;
            bot.integrity = Math.min(100, bot.integrity + 3);
            const a = player.angle + (Math.random() - 0.5) * Math.PI * 1.8;
            const d = 800 + Math.random() * 1100;
            Object.assign(
              orb,
              createOrb(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d, activeZone)
            );
            break;
          }
        }

        // Bot hazard collisions
        if (bot.invulnTimer <= 0) {
          for (let hIdx = 0; hIdx < this.hazards.length; hIdx++) {
            const h = this.hazards[hIdx];
            const bd = Math.hypot(h.x - bot.x, h.y - bot.y);
            if (bd > 220) continue;

            let hit = false;
            if (h.type === 'latency_spike') {
              const segs = getLatencySegments(h, this.time);
              for (let s = 0; s < segs.length; s++) {
                const res = distToSegmentSq(bot.x, bot.y, segs[s].x1, segs[s].y1, segs[s].x2, segs[s].y2);
                if (res.distSq <= (h.thickness + bot.headRadius) ** 2) {
                  hit = true;
                  bot.integrity -= 34;
                  break;
                }
              }
            } else if (h.type === 'signal_clipping' && bd <= h.radius) {
              bot.score = Math.max(0, bot.score - 25 * dt);
              bot.integrity -= 12 * dt;
            } else if (
              h.type === 'packet_loss' &&
              pointInRotatedBox(bot.x, bot.y, h.x, h.y, h.width * 0.5, h.height * 0.5, h.angle, 8)
            ) {
              hit = true;
              bot.integrity -= 28;
            }

            if (hit) {
              bot.invulnTimer = 0.7;
              bot.hitFlash = 1;
              this._spawnBurst(bot.x, bot.y, bot.color, 7, 130);
              break;
            }
          }
        }

        // Bot destroyed -> bursts into collectible frequency orbs & respawns offscreen
        if (bot.integrity <= 0) {
          this._spawnBurst(bot.x, bot.y, bot.color, 18, 200);
          for (let d = 0; d < 6; d++) {
            const oa = (d / 6) * Math.PI * 2;
            this.orbs.push(
              createOrb(bot.x + Math.cos(oa) * 28, bot.y + Math.sin(oa) * 28, activeZone, d === 0)
            );
          }
          const ra = Math.random() * Math.PI * 2;
          const rd = 1250 + Math.random() * 550;
          bot.x = player.x + Math.cos(ra) * rd;
          bot.y = player.y + Math.sin(ra) * rd;
          bot.integrity = 100;
          bot.thermalLoad = 0;
          bot.score = Math.max(40, Math.floor(activeZone.minScore + Math.random() * 240));
          bot._initTrail();
        }
      }

      // 8. Particles & Floating Texts
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.08, dt);
        p.vy *= Math.pow(0.08, dt);
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y -= 34 * dt;
        ft.life -= dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }

      // 9. Zone Progression Check
      const nextZoneIdx = getZoneIndexForScore(player.score, this.currentZoneIndex);
      if (nextZoneIdx !== this.currentZoneIndex) {
        this._transitionToZone(nextZoneIdx, true);
      }

      if (this._bannerTimer > 0) {
        this._bannerTimer -= dt;
        if (this._bannerTimer <= 0) {
          this.zoneBanner.classList.add('hidden');
        }
      }

      // 10. Hardware Telemetry Calculations & HUD Refresh
      const speedNorm = Math.max(
        0,
        (player.speed - player.baseSpeed * 0.78) / (player.boostSpeed - player.baseSpeed * 0.78)
      );
      const targetCpu =
        14 +
        speedNorm * 24 +
        (player.isBoosting ? 18 : 0) +
        this.particles.length * 0.14 +
        this.currentZoneIndex * 4.5 +
        this.audio.overall * 18;
      this.cpuLoad += (Math.min(99, Math.max(12, targetCpu)) - this.cpuLoad) * Math.min(1, dt * 6);
      this.maxCpuLoad = Math.max(this.maxCpuLoad, this.cpuLoad);

      this._fpsTimer += dt;
      if (this._fpsTimer >= 0.25) {
        this._fpsTimer = 0;
        this.hudFps.textContent = `${Math.round(this.fpsSmoothed)} FPS`;
      }

      this._lbTimer += dt;
      if (this._lbTimer >= 0.18) {
        this._lbTimer = 0;
        this._updateLeaderboard();
      }

      this._updateHUD();
    }

    _damagePlayer(amount, cause, audioKind, burstColor) {
      const p = this.player;
      p.integrity = Math.max(0, p.integrity - amount);
      p.invulnTimer = 0.85;
      p.hitFlash = 1.0;
      this.lastDamageCause = cause;
      this.camera.shakeMag = Math.max(this.camera.shakeMag, 13);
      this.audio.playHazardHit(audioKind);
      this._spawnBurst(p.x, p.y, burstColor, 16, 210);
      this._addFloatingText(p.x, p.y - 24, `-${amount}% INTEGRITY`, burstColor);
    }

    _updateHUD() {
      const p = this.player;
      if (!p) return;

      this.hudScore.textContent = Math.floor(p.score).toLocaleString();
      this.hudLength.textContent = p.trail.length;

      const intPct = Math.round(p.integrity);
      this.hudIntegrityText.textContent = `${intPct}%`;
      this.hudIntegrityBar.style.width = `${intPct}%`;
      this.hudIntegrityBar.classList.toggle('low', intPct <= 35);

      const cpuPct = Math.round(this.cpuLoad);
      this.hudCpuText.textContent = `${cpuPct}%`;
      this.hudCpuBar.style.width = `${cpuPct}%`;
      this.hudCpuBar.classList.toggle('high', cpuPct >= 75);

      const thermPct = Math.round(p.thermalLoad);
      this.hudThermalText.textContent = `${thermPct}%`;
      this.hudThermalBar.style.width = `${thermPct}%`;
      this.hudThermalBar.classList.toggle('hot', thermPct >= 75 || p.throttleTimer > 0);
      this.hudThrottleTag.classList.toggle('hidden', p.throttleTimer <= 0);

      // Update mini spectrum bars from Web Audio AnalyserNode
      const bins = this.audio.spectrumBins;
      for (let i = 0; i < this.spectrumBars.length; i++) {
        const h = Math.max(3, Math.round(3 + (bins[i] || 0) * 14));
        this.spectrumBars[i].style.height = `${h}px`;
      }

      // Active Zone progress chip
      const zone = ZONES[this.currentZoneIndex];
      const nextZone = ZONES[this.currentZoneIndex + 1];
      this.hudZoneIndex.textContent = zone.code;
      this.hudZoneName.textContent = zone.name.toUpperCase();
      if (nextZone) {
        this.hudZoneNext.textContent = `NEXT ${nextZone.minScore}`;
        const span = nextZone.minScore - zone.minScore;
        const pct = Math.max(0, Math.min(100, ((p.score - zone.minScore) / span) * 100));
        this.hudZoneBar.style.width = `${pct}%`;
      } else {
        this.hudZoneNext.textContent = 'MAX ZONE';
        this.hudZoneBar.style.width = '100%';
      }
    }

    _updateLeaderboard() {
      if (!this.player) return;
      const entries = [this.player, ...this.bots]
        .map((e) => ({
          name: e.name,
          score: Math.floor(e.score),
          color: e.isPlayer ? this.currentTheme.playerGlow : e.color,
          isPlayer: e.isPlayer
        }))
        .sort((a, b) => b.score - a.score);

      const frag = document.createDocumentFragment();
      for (let i = 0; i < entries.length; i++) {
        const item = entries[i];
        const li = document.createElement('li');
        li.className = 'lb-row' + (item.isPlayer ? ' is-player' : '');
        li.innerHTML = `
          <span class="lb-left">
            <span class="lb-rank">${i + 1}</span>
            <span class="lb-swatch" style="background:${item.color}"></span>
            <span class="lb-name">${item.name}</span>
          </span>
          <span class="lb-score">${item.score}</span>
        `;
        frag.appendChild(li);
      }
      this.leaderboardList.innerHTML = '';
      this.leaderboardList.appendChild(frag);
    }
  }

  global.addEventListener('DOMContentLoaded', () => {
    WaveformIO.instance = new WaveformGame();
  });
})(window);
