(function (global) {
  'use strict';

  const WaveformIO = (global.WaveformIO = global.WaveformIO || {});

  class GameRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.lightCanvas = document.createElement('canvas');
      this.lightCtx = this.lightCanvas.getContext('2d');

      this.width = 1280;
      this.height = 720;
      this.dpr = 1;
      this.resize();
    }

    resize() {
      this.dpr = Math.min(2, global.devicePixelRatio || 1);
      this.width = global.innerWidth || 1280;
      this.height = global.innerHeight || 720;
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.lightCanvas.width = Math.max(1, Math.floor(this.width * 0.5));
      this.lightCanvas.height = Math.max(1, Math.floor(this.height * 0.5));
    }

    render(state) {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const theme = state.theme;
      const audio = state.audio;
      const cam = state.camera;
      const time = state.time;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // 1. Background fill & subtle radial vignette
      const grad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.08,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.85
      );
      grad.addColorStop(0, theme.bgSecondary);
      grad.addColorStop(1, theme.bg);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Camera offset with screen shake
      const shakeX = cam.shakeX || 0;
      const shakeY = cam.shakeY || 0;
      const viewLeft = cam.x - w * 0.5 + shakeX;
      const viewTop = cam.y - h * 0.5 + shakeY;

      // 2. Audio-reactive Infinite Arena Grid / Paper / Circuit Layer
      this._drawGrid(ctx, w, h, viewLeft, viewTop, theme, audio, time);

      // 3. Real-time Audio Oscilloscope Waveform Background
      this._drawAudioBackdropWaveform(ctx, w, h, theme, audio, time);

      // World Space Transform
      ctx.save();
      ctx.translate(-viewLeft, -viewTop);

      // 4. Underwater Ocean Currents (Immersion & Liquid Compass)
      if (theme.currentStrength > 4) {
        this._drawOceanCurrents(ctx, cam, w, h, theme, time);
      }

      // 5. Collectibles (cull outside viewport)
      const pad = 120;
      const minX = viewLeft - pad;
      const maxX = viewLeft + w + pad;
      const minY = viewTop - pad;
      const maxY = viewTop + h + pad;

      for (let i = 0; i < state.orbs.length; i++) {
        const orb = state.orbs[i];
        if (orb.x < minX || orb.x > maxX || orb.y < minY || orb.y > maxY) continue;
        this._drawOrb(ctx, orb, theme, audio, time);
      }

      // 6. Hazards
      for (let i = 0; i < state.hazards.length; i++) {
        const hz = state.hazards[i];
        if (hz.x < minX - 240 || hz.x > maxX + 240 || hz.y < minY - 240 || hz.y > maxY + 240) continue;
        this._drawHazard(ctx, hz, theme, audio, time);
      }

      // 7. Particles
      this._drawParticles(ctx, state.particles, theme);

      // 8. AI Bot Waveforms
      for (let i = 0; i < state.bots.length; i++) {
        const bot = state.bots[i];
        this._drawWaveEntity(ctx, bot, theme, audio, time);
      }

      // 9. Player Waveform
      if (state.player) {
        this._drawWaveEntity(ctx, state.player, theme, audio, time);
      }

      // 10. Floating Score / Status Popups
      this._drawFloatingTexts(ctx, state.floatingTexts, theme);

      ctx.restore();

      // 11. Lights Out Darkness Veil & Synchronized Sonar Illumination
      if (theme.darknessLevel > 0.03) {
        this._drawLightsOutVeil(ctx, w, h, viewLeft, viewTop, state, theme);
      } else if (state.sonarPulses.length > 0) {
        // Subtle glowing sonar rings even during transition out of Lights Out
        ctx.save();
        ctx.translate(-viewLeft, -viewTop);
        this._drawSonarRings(ctx, state.sonarPulses, theme);
        ctx.restore();
      }

      // 12. Offscreen/Overheat Vignette Alert
      if (state.player && state.player.throttleTimer > 0) {
        const pulse = 0.14 + 0.08 * Math.sin(time * 14);
        ctx.strokeStyle = `rgba(255, 50, 75, ${pulse * 2.2})`;
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, w - 8, h - 8);
      }

      ctx.restore();
    }

    _drawGrid(ctx, w, h, viewLeft, viewTop, theme, audio, time) {
      const gridSize = 90;
      const offsetX = -((viewLeft % gridSize) + gridSize) % gridSize;
      const offsetY = -((viewTop % gridSize) + gridSize) % gridSize;

      const bassBoost = audio.bass * 0.16 + audio.beatPulse * 0.06;
      const alpha = Math.min(0.42, theme.gridAlpha + bassBoost);

      ctx.save();
      ctx.strokeStyle = theme.grid;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1 + audio.bass * 0.85;

      ctx.beginPath();
      for (let x = offsetX; x < w; x += gridSize) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = offsetY; y < h; y += gridSize) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Major drafting lines in Paper Cut or glowing nodes in dark zones
      const majorSize = gridSize * 3;
      const mOffX = -((viewLeft % majorSize) + majorSize) % majorSize;
      const mOffY = -((viewTop % majorSize) + majorSize) % majorSize;

      if (theme.paperWeight > 0.3) {
        ctx.globalAlpha = alpha * 1.45 * theme.paperWeight;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (let x = mOffX; x < w; x += majorSize) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
        }
        for (let y = mOffY; y < h; y += majorSize) {
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
        }
        ctx.stroke();
      } else {
        // Pulsing DSP grid intersection nodes
        ctx.fillStyle = theme.accent;
        ctx.globalAlpha = Math.min(0.5, 0.12 + audio.bass * 0.35);
        const nodeR = 1.5 + audio.bass * 2.2;
        for (let x = mOffX; x < w; x += majorSize) {
          for (let y = mOffY; y < h; y += majorSize) {
            ctx.fillRect(x - nodeR * 0.5, y - nodeR * 0.5, nodeR, nodeR);
          }
        }
      }

      // Liquid Compass Circuit-Board Bus Traces
      if (theme.circuitWeight > 0.05) {
        const cell = 180;
        const cOffX = -((viewLeft % cell) + cell) % cell;
        const cOffY = -((viewTop % cell) + cell) % cell;
        const startCol = Math.floor(viewLeft / cell);
        const startRow = Math.floor(viewTop / cell);

        ctx.strokeStyle = theme.accentSecondary;
        ctx.fillStyle = theme.accent;
        ctx.lineWidth = 1.4 + audio.mid * 1.2;
        ctx.globalAlpha = (0.14 + audio.overall * 0.22) * theme.circuitWeight;

        for (let gx = cOffX - cell, c = startCol - 1; gx < w + cell; gx += cell, c++) {
          for (let gy = cOffY - cell, r = startRow - 1; gy < h + cell; gy += cell, r++) {
            const hash = Math.abs(Math.sin(c * 12.9898 + r * 78.233) * 43758.5453) % 1;
            if (hash > 0.45) {
              ctx.beginPath();
              ctx.moveTo(gx, gy);
              if (hash > 0.72) {
                ctx.lineTo(gx + cell * 0.5, gy);
                ctx.lineTo(gx + cell * 0.75, gy + cell * 0.25);
                ctx.lineTo(gx + cell, gy + cell * 0.25);
              } else {
                ctx.lineTo(gx, gy + cell * 0.5);
                ctx.lineTo(gx + cell * 0.35, gy + cell * 0.85);
              }
              ctx.stroke();

              // Glowing via pad
              ctx.beginPath();
              ctx.arc(gx, gy, 2.5 + audio.bass * 2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      ctx.restore();
    }

    _drawAudioBackdropWaveform(ctx, w, h, theme, audio, time) {
      const samples = audio.waveSamples;
      if (!samples || samples.length === 0) return;

      ctx.save();
      const midY = h * 0.5;
      const amp = (42 + audio.overall * 130) * (theme.isLight ? 0.65 : 1.0);

      // Primary live oscilloscope trace
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const px = (i / (samples.length - 1)) * w;
        const py = midY + samples[i] * amp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = theme.waveformBg;
      ctx.lineWidth = 2.0 + audio.bass * 2.5;
      ctx.globalAlpha = theme.isLight ? 0.14 : 0.19 + audio.overall * 0.14;
      ctx.stroke();

      // Secondary phase-shifted harmonic shadow trace
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const px = (i / (samples.length - 1)) * w;
        const sway = Math.sin(i * 0.18 + time * 2.4) * 14;
        const py = midY - samples[samples.length - 1 - i] * amp * 0.55 + sway;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = theme.accentSecondary;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = theme.isLight ? 0.09 : 0.12 + audio.mid * 0.12;
      ctx.stroke();

      ctx.restore();
    }

    _drawOceanCurrents(ctx, cam, w, h, theme, time) {
      const getCurrent = WaveformIO.Entities.getOceanCurrent;
      const spacing = 170;
      const startX = Math.floor((cam.x - w * 0.6) / spacing) * spacing;
      const endX = cam.x + w * 0.6;
      const startY = Math.floor((cam.y - h * 0.6) / spacing) * spacing;
      const endY = cam.y + h * 0.6;

      ctx.save();
      ctx.strokeStyle = theme.accent;
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.22;

      for (let x = startX; x <= endX; x += spacing) {
        for (let y = startY; y <= endY; y += spacing) {
          const drift = (time * 38) % spacing;
          const px = x + Math.sin(y * 0.01 + time) * 16;
          const py = y + Math.cos(x * 0.01 + time) * 16;
          const c = getCurrent(px, py, time, theme.currentStrength);
          const mag = Math.hypot(c.vx, c.vy) || 1;
          const ux = c.vx / mag;
          const uy = c.vy / mag;
          const ox = px + ux * drift * 0.45;
          const oy = py + uy * drift * 0.45;

          ctx.beginPath();
          ctx.moveTo(ox - ux * 16, oy - uy * 16);
          ctx.lineTo(ox + ux * 18, oy + uy * 18);
          // Subtle chevron tip
          ctx.lineTo(ox + ux * 12 - uy * 4, oy + uy * 12 + ux * 4);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawOrb(ctx, orb, theme, audio, time) {
      const pulse = 1 + 0.14 * Math.sin(time * 4.5 + orb.pulsePhase) + audio.mid * 0.18;
      const r = orb.radius * pulse;

      ctx.save();
      ctx.translate(orb.x, orb.y);

      if (orb.kind === 'note') {
        // Spinning harmonic outer ring
        ctx.strokeStyle = orb.color;
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.72;
        ctx.save();
        ctx.rotate(time * 1.6 + orb.pulsePhase);
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Glow disc
        ctx.globalAlpha = theme.isLight ? 0.18 : 0.28;
        ctx.fillStyle = orb.color;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
        ctx.fill();

        // Crisp drawn Musical Note Glyph
        ctx.globalAlpha = 1;
        ctx.fillStyle = orb.color;
        ctx.strokeStyle = orb.color;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        if (orb.noteType === 0) {
          // Single eighth note
          ctx.beginPath();
          ctx.ellipse(-2, 5, 4.8, 3.5, -0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(2, 4);
          ctx.lineTo(2, -8);
          ctx.quadraticCurveTo(8, -5, 7, 0);
          ctx.stroke();
        } else {
          // Beamed eighth pair
          ctx.beginPath();
          ctx.ellipse(-5, 5, 4, 3, -0.35, 0, Math.PI * 2);
          ctx.ellipse(4, 3.5, 4, 3, -0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-1.5, 4);
          ctx.lineTo(-1.5, -7);
          ctx.lineTo(7.5, -8.5);
          ctx.lineTo(7.5, 2.5);
          ctx.stroke();
        }
      } else {
        // Frequency Orb
        ctx.globalAlpha = theme.isLight ? 0.22 : 0.30;
        ctx.fillStyle = orb.color;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.7, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.95;
        ctx.fillStyle = orb.color;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = theme.isLight ? '#FFFFFF' : '#F8FAFC';
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(-r * 0.22, -r * 0.22, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawHazard(ctx, hz, theme, audio, time) {
      if (hz.type === 'latency_spike') {
        const segs = WaveformIO.Entities.getLatencySegments(hz, time);
        ctx.save();

        // Corridor link beam in Tight Squeeze style
        if (segs.length === 2) {
          ctx.strokeStyle = theme.hazardRed;
          ctx.globalAlpha = 0.16 + 0.08 * Math.sin(time * 8);
          ctx.lineWidth = 1.2;
          ctx.setLineDash([5, 7]);
          ctx.beginPath();
          ctx.moveTo(segs[0].x1, segs[0].y1);
          ctx.lineTo(segs[1].x1, segs[1].y1);
          ctx.moveTo(segs[0].x2, segs[0].y2);
          ctx.lineTo(segs[1].x2, segs[1].y2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        for (let s = 0; s < segs.length; s++) {
          const seg = segs[s];
          const dx = seg.x2 - seg.x1;
          const dy = seg.y2 - seg.y1;
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;
          const nx = -uy;
          const ny = ux;

          // Glow backdrop
          ctx.strokeStyle = theme.hazardRed;
          ctx.globalAlpha = theme.isLight ? 0.18 : 0.28 + audio.bass * 0.15;
          ctx.lineWidth = 18;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
          ctx.stroke();

          // Jagged red spike teeth
          const teeth = Math.max(6, Math.floor(len / 14));
          ctx.fillStyle = theme.hazardRed;
          ctx.globalAlpha = 0.94;
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          for (let i = 0; i <= teeth; i++) {
            const t = i / teeth;
            const bx = seg.x1 + dx * t;
            const by = seg.y1 + dy * t;
            const jitter = i % 2 === 0 ? 1 : -1;
            const spikeAmp = (i === 0 || i === teeth) ? 0 : 9 + Math.sin(time * 12 + i) * 2.5;
            ctx.lineTo(bx + nx * jitter * spikeAmp, by + ny * jitter * spikeAmp);
          }
          ctx.closePath();
          ctx.fill();

          // Crisp inner core
          ctx.strokeStyle = theme.isLight ? '#FFF5F5' : '#FFD6DC';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
          ctx.stroke();
        }

        ctx.restore();
        return;
      }

      if (hz.type === 'signal_clipping') {
        ctx.save();
        ctx.translate(hz.x, hz.y);
        const pulseR = hz.radius * (1 + 0.06 * Math.sin(time * 7 + hz.phase));

        // Translucent static interference field
        ctx.fillStyle = theme.clipColor;
        ctx.globalAlpha = theme.isLight ? 0.12 : 0.18 + audio.high * 0.1;
        ctx.beginPath();
        ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
        ctx.fill();

        // Clipped square-wave perimeter ring
        ctx.strokeStyle = theme.clipColor;
        ctx.lineWidth = 2.2;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        const steps = 36;
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const jitter = Math.sin(a * 9 + time * 14 + hz.seed) > 0 ? 5 : -5;
          const r = pulseR + jitter;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Static scanlines inside zone
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = theme.isLight ? theme.clipColor : '#FF85B3';
        for (let k = 0; k < 5; k++) {
          const sy = Math.sin(time * 15 + k * 2.1 + hz.seed) * (pulseR * 0.65);
          const sw = (0.35 + 0.4 * Math.abs(Math.cos(time * 9 + k))) * pulseR;
          ctx.fillRect(-sw * 0.5, sy - 1.2, sw, 2.4);
        }

        // Mini label
        ctx.globalAlpha = 0.72;
        ctx.font = '700 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('CLIPPING', 0, 3);

        ctx.restore();
        return;
      }

      if (hz.type === 'packet_loss') {
        ctx.save();
        ctx.translate(hz.x, hz.y);
        ctx.rotate(hz.angle);
        const hw = hz.width * 0.5;
        const hh = hz.height * 0.5;
        const flicker = Math.sin(time * 18 + hz.phase) > -0.7;

        // Void tear interior
        ctx.fillStyle = theme.isLight ? 'rgba(20, 24, 32, 0.85)' : 'rgba(2, 4, 10, 0.92)';
        ctx.fillRect(-hw, -hh, hz.width, hz.height);

        // Glitch border
        ctx.strokeStyle = theme.packetColor;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.globalAlpha = flicker ? 0.9 : 0.35;
        ctx.strokeRect(-hw, -hh, hz.width, hz.height);
        ctx.setLineDash([]);

        // Missing-packet glitch bars
        if (flicker) {
          ctx.fillStyle = theme.hazardRed;
          ctx.globalAlpha = 0.75;
          const barX = Math.sin(time * 11 + hz.phase) * (hw * 0.4);
          ctx.fillRect(barX - 18, -4, 36, 3);
          ctx.fillStyle = theme.packetColor;
          ctx.font = '700 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('PKT LOSS', 0, 9);
        }

        ctx.restore();
      }
    }

    _drawWaveEntity(ctx, entity, theme, audio, time) {
      const trail = entity.trail;
      if (!trail || trail.length < 2) return;

      const isFlickering = entity.invulnTimer > 0 && Math.floor(time * 18) % 2 === 0;
      const baseColor = entity.hitFlash > 0.25
        ? theme.hazardRed
        : entity.clipFlash > 0.25
        ? theme.clipColor
        : entity.isPlayer
        ? theme.playerGlow
        : entity.color;

      const waveAmp =
        (entity.isPlayer ? 8.5 : 6.5) *
        (1 + audio.mid * 0.75 + (entity.isBoosting ? 0.5 : 0));

      ctx.save();
      ctx.globalAlpha = isFlickering ? 0.42 : 1.0;

      // Compute undulating wave points along spine normals
      const points = [];
      const n = trail.length;
      for (let i = 0; i < n; i++) {
        const curr = trail[i];
        const next = trail[Math.min(n - 1, i + 1)];
        const prev = trail[Math.max(0, i - 1)];
        const tx = prev.x - next.x;
        const ty = prev.y - next.y;
        const tLen = Math.hypot(tx, ty) || 1;
        const nx = -ty / tLen;
        const ny = tx / tLen;

        // Taper smoothly at head & tail
        const u = i / (n - 1);
        const envelope = Math.sin(u * Math.PI) * (1 - u * 0.35);
        const harmonic =
          Math.sin(i * 0.52 - entity.phase) * 0.72 +
          Math.sin(i * 1.15 - entity.phase * 1.7) * 0.28;
        const jitter = entity.clipFlash > 0.1 ? (Math.random() - 0.5) * 9 : 0;
        const offset = harmonic * waveAmp * envelope + jitter;

        points.push({
          x: curr.x + nx * offset,
          y: curr.y + ny * offset
        });
      }

      const hasDropout = entity.dropoutTimer > 0;

      // Outer luminous aura stroke
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = baseColor;
      ctx.globalAlpha = (isFlickering ? 0.22 : theme.isLight ? 0.26 : 0.38) + audio.overall * 0.22;
      ctx.lineWidth = entity.isPlayer ? (entity.isBoosting ? 18 : 13) : 10;
      if (hasDropout) ctx.setLineDash([16, 14]);
      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        if (i === 0) ctx.moveTo(points[i].x, points[i].y);
        else ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.stroke();

      // Core glowing waveform ribbon
      ctx.globalAlpha = isFlickering ? 0.5 : 0.96;
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = entity.isPlayer ? 4.4 : 3.4;
      ctx.stroke();

      // Inner bright filament
      ctx.strokeStyle = theme.isLight ? '#FFFFFF' : '#F0FDFF';
      ctx.lineWidth = entity.isPlayer ? 1.8 : 1.2;
      ctx.globalAlpha = isFlickering ? 0.35 : 0.85;
      ctx.stroke();
      ctx.setLineDash([]);

      // Wave Head Crest
      ctx.save();
      ctx.translate(entity.x, entity.y);
      ctx.rotate(entity.angle);

      if (entity.isBoosting) {
        ctx.strokeStyle = entity.isPlayer ? theme.accentSecondary : entity.accent;
        ctx.lineWidth = 2.2;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(-14, -12);
        ctx.lineTo(14, 0);
        ctx.lineTo(-14, 12);
        ctx.stroke();
      }

      ctx.fillStyle = baseColor;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-8, -8);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(2, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Bot name label & mini integrity indicator
      if (!entity.isPlayer) {
        ctx.globalAlpha = 0.78;
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = theme.isLight ? '#1D2025' : '#E2E8F0';
        ctx.fillText(entity.name, entity.x, entity.y - 18);
      }

      ctx.restore();
    }

    _drawParticles(ctx, particles, theme) {
      if (particles.length === 0) return;
      ctx.save();
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = alpha * (theme.isLight ? 0.85 : 0.95);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawFloatingTexts(ctx, texts, theme) {
      if (texts.length === 0) return;
      ctx.save();
      ctx.font = '800 12px monospace';
      ctx.textAlign = 'center';
      for (let i = 0; i < texts.length; i++) {
        const ft = texts[i];
        const alpha = Math.max(0, ft.life / ft.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = ft.color || (theme.isLight ? '#111827' : '#FFFFFF');
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.restore();
    }

    _drawLightsOutVeil(ctx, w, h, viewLeft, viewTop, state, theme) {
      const lCtx = this.lightCtx;
      const lw = this.lightCanvas.width;
      const lh = this.lightCanvas.height;
      const sx = lw / w;
      const sy = lh / h;

      lCtx.save();
      lCtx.globalCompositeOperation = 'source-over';
      lCtx.clearRect(0, 0, lw, lh);
      lCtx.fillStyle = `rgba(2, 3, 8, ${(theme.darknessLevel * 0.92).toFixed(3)})`;
      lCtx.fillRect(0, 0, lw, lh);

      lCtx.globalCompositeOperation = 'destination-out';

      // Player tight acoustic headlamp aura
      if (state.player) {
        const px = (state.player.x - viewLeft) * sx;
        const py = (state.player.y - viewTop) * sy;
        const rad = 205 * sx;
        const pg = lCtx.createRadialGradient(px, py, rad * 0.12, px, py, rad);
        pg.addColorStop(0, 'rgba(0,0,0,1)');
        pg.addColorStop(0.65, 'rgba(0,0,0,0.65)');
        pg.addColorStop(1, 'rgba(0,0,0,0)');
        lCtx.fillStyle = pg;
        lCtx.beginPath();
        lCtx.arc(px, py, rad, 0, Math.PI * 2);
        lCtx.fill();
      }

      // Rhythmic Sonar Light Pulses illuminate the entire arena!
      for (let i = 0; i < state.sonarPulses.length; i++) {
        const sp = state.sonarPulses[i];
        const cx = (sp.x - viewLeft) * sx;
        const cy = (sp.y - viewTop) * sy;
        const r = Math.max(4, sp.radius * sx);
        const fade = Math.max(0, 1 - sp.radius / sp.maxRadius);
        const g = lCtx.createRadialGradient(cx, cy, Math.max(1, r * 0.25), cx, cy, r);
        g.addColorStop(0, `rgba(0,0,0,${(0.75 * fade * sp.intensity).toFixed(3)})`);
        g.addColorStop(0.75, `rgba(0,0,0,${(0.95 * fade * sp.intensity).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        lCtx.fillStyle = g;
        lCtx.beginPath();
        lCtx.arc(cx, cy, r, 0, Math.PI * 2);
        lCtx.fill();
      }
      lCtx.restore();

      // Composite veil over main scene
      ctx.drawImage(this.lightCanvas, 0, 0, w, h);

      // Draw crisp glowing sonar wave arcs & re-highlight player on top of veil
      ctx.save();
      ctx.translate(-viewLeft, -viewTop);
      this._drawSonarRings(ctx, state.sonarPulses, theme);
      if (state.player) {
        this._drawWaveEntity(ctx, state.player, theme, state.audio, state.time);
      }
      ctx.restore();
    }

    _drawSonarRings(ctx, pulses, theme) {
      if (pulses.length === 0) return;
      ctx.save();
      for (let i = 0; i < pulses.length; i++) {
        const sp = pulses[i];
        const fade = Math.max(0, 1 - sp.radius / sp.maxRadius);
        ctx.strokeStyle = sp.color || theme.accent;
        ctx.globalAlpha = fade * 0.72 * sp.intensity;
        ctx.lineWidth = 2.5 + fade * 3.5;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  WaveformIO.GameRenderer = GameRenderer;
})(window);
