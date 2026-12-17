(function (global) {
  'use strict';

  const WaveformIO = (global.WaveformIO = global.WaveformIO || {});

  const BOT_PROFILES = [
    { name: 'OBOE_DSP', color: '#FF6B6B', accent: '#FFD166' },
    { name: 'FLUTE_FFT', color: '#4ECDC4', accent: '#A8F9FF' },
    { name: 'CLARINET_IRQ', color: '#A78BFA', accent: '#F472B6' },
    { name: 'BASSOON_BUS', color: '#F59E0B', accent: '#FDE68A' },
    { name: 'SAX_DMA', color: '#EC4899', accent: '#38BDF8' },
    { name: 'HORN_PLL', color: '#10B981', accent: '#6EE7B7' },
    { name: 'PICCOLO_CLK', color: '#3B82F6', accent: '#93C5FD' },
    { name: 'TUBA_DAC', color: '#F97316', accent: '#FB7185' }
  ];

  const FREQ_LABELS = ['220Hz', '330Hz', '440Hz', '528Hz', '660Hz', '880Hz'];
  const SPINE_SPACING = 8;

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function distToSegmentSq(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0.0001) {
      const ex = px - x1;
      const ey = py - y1;
      return { distSq: ex * ex + ey * ey, cx: x1, cy: y1 };
    }
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    const ex = px - cx;
    const ey = py - cy;
    return { distSq: ex * ex + ey * ey, cx, cy };
  }

  function pointInRotatedBox(px, py, bx, by, halfW, halfH, angle, pad) {
    const dx = px - bx;
    const dy = py - by;
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    return Math.abs(lx) <= halfW + pad && Math.abs(ly) <= halfH + pad;
  }

  function getOceanCurrent(x, y, time, strength) {
    if (strength <= 0.5) return { vx: 0, vy: 0 };
    const scale = 0.0018;
    const a =
      Math.sin(x * scale + time * 0.45) * 1.4 +
      Math.cos(y * scale * 1.3 - time * 0.35) * 1.1;
    const mag = strength * (0.65 + 0.35 * Math.sin((x + y) * 0.0012 + time * 0.7));
    return {
      vx: Math.cos(a) * mag,
      vy: Math.sin(a) * mag
    };
  }

  class WaveEntity {
    constructor(opts) {
      this.id = opts.id;
      this.name = opts.name;
      this.isPlayer = !!opts.isPlayer;
      this.color = opts.color;
      this.accent = opts.accent || opts.color;

      this.x = opts.x || 0;
      this.y = opts.y || 0;
      this.angle = opts.angle || 0;
      this.targetAngle = this.angle;

      this.baseSpeed = opts.baseSpeed || 242;
      this.boostSpeed = opts.boostSpeed || 435;
      this.speed = this.baseSpeed;
      this.turnSpeed = opts.turnSpeed || 5.4;

      this.score = opts.score || 0;
      this.integrity = 100;
      this.thermalLoad = 0;
      this.throttleTimer = 0;
      this.isBoosting = false;

      this.invulnTimer = 0;
      this.hitFlash = 0;
      this.clipFlash = 0;
      this.dropoutTimer = 0;
      this.phase = Math.random() * Math.PI * 2;
      this.aiTimer = 0;
      this.aiWanderAngle = this.angle;
      this.aiBoostTimer = 0;

      this.headRadius = this.isPlayer ? 11 : 10;
      this.trail = [];
      this._initTrail();
    }

    _initTrail() {
      const len = this.getTargetLength();
      this.trail = [];
      for (let i = 0; i < len; i++) {
        this.trail.push({
          x: this.x - Math.cos(this.angle) * i * SPINE_SPACING,
          y: this.y - Math.sin(this.angle) * i * SPINE_SPACING
        });
      }
    }

    getTargetLength() {
      // Grows smoothly with Sample Rate Score
      return Math.min(115, 18 + Math.floor(Math.max(0, this.score) / 22));
    }

    updateSpine(dt, currentVx, currentVy) {
      this.phase += dt * (this.isBoosting ? 16 : 9);

      // Gentle drift on trail nodes when inside ocean currents
      if (currentVx !== 0 || currentVy !== 0) {
        const driftScale = 0.25 * dt;
        for (let i = 1; i < this.trail.length; i++) {
          this.trail[i].x += currentVx * driftScale;
          this.trail[i].y += currentVy * driftScale;
        }
      }

      this.trail[0].x = this.x;
      this.trail[0].y = this.y;

      const targetLen = this.getTargetLength();
      while (this.trail.length < targetLen) {
        const last = this.trail[this.trail.length - 1];
        this.trail.push({ x: last.x, y: last.y });
      }
      if (this.trail.length > targetLen) {
        this.trail.length = targetLen;
      }

      // Constrain spine nodes to exact SPINE_SPACING for silky consistent waveform geometry
      for (let i = 1; i < this.trail.length; i++) {
        const prev = this.trail[i - 1];
        const curr = this.trail[i];
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.0001) {
          curr.x = prev.x + (dx / d) * SPINE_SPACING;
          curr.y = prev.y + (dy / d) * SPINE_SPACING;
        }
      }
    }

    stepPhysics(dt, currentVx, currentVy) {
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 3.5);
      if (this.clipFlash > 0) this.clipFlash = Math.max(0, this.clipFlash - dt * 4.0);
      if (this.dropoutTimer > 0) this.dropoutTimer = Math.max(0, this.dropoutTimer - dt);

      let throttledJustNow = false;
      if (this.throttleTimer > 0) {
        this.throttleTimer = Math.max(0, this.throttleTimer - dt);
        this.isBoosting = false;
        this.thermalLoad = Math.max(25, this.thermalLoad - 30 * dt);
      } else if (this.isBoosting) {
        this.thermalLoad += 29 * dt;
        if (this.thermalLoad >= 100) {
          this.thermalLoad = 100;
          this.throttleTimer = 2.6;
          this.isBoosting = false;
          throttledJustNow = true;
        }
      } else {
        this.thermalLoad = Math.max(0, this.thermalLoad - 19 * dt);
      }

      const desiredSpeed =
        this.throttleTimer > 0
          ? this.baseSpeed * 0.78
          : this.isBoosting
          ? this.boostSpeed
          : this.baseSpeed;
      this.speed += (desiredSpeed - this.speed) * Math.min(1, dt * 10);

      const diff = normalizeAngle(this.targetAngle - this.angle);
      const maxTurn = this.turnSpeed * dt;
      if (Math.abs(diff) <= maxTurn) {
        this.angle = this.targetAngle;
      } else {
        this.angle = normalizeAngle(this.angle + Math.sign(diff) * maxTurn);
      }

      this.x += (Math.cos(this.angle) * this.speed + currentVx) * dt;
      this.y += (Math.sin(this.angle) * this.speed + currentVy) * dt;

      this.updateSpine(dt, currentVx, currentVy);
      return throttledJustNow;
    }
  }

  function createOrb(x, y, zone, forceNote) {
    const isNote = forceNote || Math.random() < 0.16;
    const colorPool = zone.orbColors;
    const color = isNote
      ? zone.noteColor
      : colorPool[Math.floor(Math.random() * colorPool.length)];
    return {
      kind: isNote ? 'note' : 'orb',
      x,
      y,
      vx: (Math.random() - 0.5) * 18,
      vy: (Math.random() - 0.5) * 18,
      radius: isNote ? 15 : 8 + Math.random() * 4,
      value: isNote ? 42 : 12 + Math.floor(Math.random() * 9),
      color,
      freqLabel: FREQ_LABELS[Math.floor(Math.random() * FREQ_LABELS.length)],
      pulsePhase: Math.random() * Math.PI * 2,
      noteType: Math.random() < 0.5 ? 0 : 1
    };
  }

  function createHazard(x, y, zone, headingBiasAngle) {
    const r = Math.random();
    const corridorRoll = Math.random();

    // Tight Squeeze & higher zones spawn corridor pairs more frequently
    if (r < 0.48) {
      const isCorridor = corridorRoll < zone.corridorBias;
      const angle =
        headingBiasAngle !== undefined
          ? headingBiasAngle + (Math.random() - 0.5) * 1.4
          : Math.random() * Math.PI * 2;
      const length = 125 + Math.random() * 95;
      const moveSpeed = 32 + Math.random() * 58;
      const moveAngle = angle + Math.PI * 0.5;
      return {
        type: 'latency_spike',
        x,
        y,
        length,
        thickness: 9,
        angle,
        angularVel: isCorridor ? 0 : (Math.random() - 0.5) * 0.45,
        vx: Math.cos(moveAngle) * moveSpeed * (Math.random() < 0.5 ? 1 : -1),
        vy: Math.sin(moveAngle) * moveSpeed * (Math.random() < 0.5 ? 1 : -1),
        oscPhase: Math.random() * Math.PI * 2,
        oscSpeed: 1.8 + Math.random() * 1.6,
        oscAmp: isCorridor ? 48 : 16,
        isCorridorPair: isCorridor,
        corridorGap: 68 + Math.random() * 24,
        phase: Math.random() * Math.PI * 2
      };
    }

    if (r < 0.77) {
      return {
        type: 'signal_clipping',
        x,
        y,
        radius: 68 + Math.random() * 48,
        vx: (Math.random() - 0.5) * 28,
        vy: (Math.random() - 0.5) * 28,
        phase: Math.random() * Math.PI * 2,
        seed: Math.random() * 100
      };
    }

    return {
      type: 'packet_loss',
      x,
      y,
      width: 96 + Math.random() * 68,
      height: 46 + Math.random() * 34,
      angle: Math.random() * Math.PI,
      vx: (Math.random() - 0.5) * 32,
      vy: (Math.random() - 0.5) * 32,
      phase: Math.random() * Math.PI * 2
    };
  }

  function getLatencySegments(h, time) {
    const cos = Math.cos(h.angle);
    const sin = Math.sin(h.angle);
    const nx = -sin;
    const ny = cos;
    const half = h.length * 0.5;

    if (!h.isCorridorPair) {
      const shift = Math.sin(time * h.oscSpeed + h.oscPhase) * h.oscAmp;
      const cx = h.x + nx * shift;
      const cy = h.y + ny * shift;
      return [
        {
          x1: cx - cos * half,
          y1: cy - sin * half,
          x2: cx + cos * half,
          y2: cy + sin * half
        }
      ];
    }

    // Pulsing parallel corridor walls!
    const pulse = (Math.sin(time * (h.oscSpeed + 0.7) + h.oscPhase) * 0.5 + 0.5) * 34;
    const halfGap = h.corridorGap + pulse;
    return [
      {
        x1: h.x + nx * halfGap - cos * half,
        y1: h.y + ny * halfGap - sin * half,
        x2: h.x + nx * halfGap + cos * half,
        y2: h.y + ny * halfGap + sin * half
      },
      {
        x1: h.x - nx * halfGap - cos * half,
        y1: h.y - ny * halfGap - sin * half,
        x2: h.x - nx * halfGap + cos * half,
        y2: h.y - ny * halfGap + sin * half
      }
    ];
  }

  function updateBotAI(bot, orbs, hazards, player, time, dt) {
    bot.aiTimer -= dt;
    bot.aiBoostTimer = Math.max(0, bot.aiBoostTimer - dt);

    const distToPlayer = Math.hypot(bot.x - player.x, bot.y - player.y);

    // 1. Seek best nearby orb/note
    let steerX = 0;
    let steerY = 0;
    let bestScore = -Infinity;
    let targetOrb = null;

    for (let i = 0; i < orbs.length; i++) {
      const o = orbs[i];
      const dx = o.x - bot.x;
      const dy = o.y - bot.y;
      const d = Math.hypot(dx, dy);
      if (d > 680) continue;
      const util = (o.kind === 'note' ? 3.2 : 1.0) / (d + 45);
      if (util > bestScore) {
        bestScore = util;
        targetOrb = o;
      }
    }

    if (targetOrb) {
      const dx = targetOrb.x - bot.x;
      const dy = targetOrb.y - bot.y;
      const d = Math.hypot(dx, dy) || 1;
      steerX += (dx / d) * 1.4;
      steerY += (dy / d) * 1.4;

      if (targetOrb.kind === 'note' && d < 260 && bot.thermalLoad < 65 && bot.throttleTimer <= 0) {
        bot.aiBoostTimer = 0.45;
      }
    } else {
      if (bot.aiTimer <= 0) {
        bot.aiTimer = 0.9 + Math.random() * 1.4;
        bot.aiWanderAngle += (Math.random() - 0.5) * 1.8;
      }
      steerX += Math.cos(bot.aiWanderAngle);
      steerY += Math.sin(bot.aiWanderAngle);
    }

    // 2. Keep bots roaming in the active infinite-arena neighborhood around the player
    if (distToPlayer > 1650) {
      const pullX = (player.x - bot.x) / distToPlayer;
      const pullY = (player.y - bot.y) / distToPlayer;
      const weight = Math.min(3.0, (distToPlayer - 1650) / 350);
      steerX += pullX * weight;
      steerY += pullY * weight;
    }

    // 3. Hazard avoidance repulsion
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      if (h.type === 'latency_spike') {
        const segs = getLatencySegments(h, time);
        for (let s = 0; s < segs.length; s++) {
          const seg = segs[s];
          const res = distToSegmentSq(bot.x, bot.y, seg.x1, seg.y1, seg.x2, seg.y2);
          if (res.distSq < 155 * 155) {
            const d = Math.sqrt(res.distSq) || 1;
            const rep = ((155 - d) / 155) * 4.5;
            steerX += ((bot.x - res.cx) / d) * rep;
            steerY += ((bot.y - res.cy) / d) * rep;
          }
        }
      } else {
        const avoidR = h.type === 'signal_clipping' ? h.radius + 95 : 135;
        const dx = bot.x - h.x;
        const dy = bot.y - h.y;
        const d = Math.hypot(dx, dy);
        if (d < avoidR && d > 0.1) {
          const rep = ((avoidR - d) / avoidR) * 3.8;
          steerX += (dx / d) * rep;
          steerY += (dy / d) * rep;
        }
      }
    }

    if (Math.abs(steerX) > 0.001 || Math.abs(steerY) > 0.001) {
      bot.targetAngle = Math.atan2(steerY, steerX);
    }
    bot.isBoosting = bot.aiBoostTimer > 0 && bot.thermalLoad < 82;
  }

  WaveformIO.Entities = {
    BOT_PROFILES,
    SPINE_SPACING,
    normalizeAngle,
    distToSegmentSq,
    pointInRotatedBox,
    getOceanCurrent,
    WaveEntity,
    createOrb,
    createHazard,
    getLatencySegments,
    updateBotAI
  };
})(window);
