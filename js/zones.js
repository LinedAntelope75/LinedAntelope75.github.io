(function (global) {
  'use strict';

  const WaveformIO = (global.WaveformIO = global.WaveformIO || {});

  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255
    };
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpColor(hexA, hexB, t) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const r = Math.round(lerp(a.r, b.r, t));
    const g = Math.round(lerp(a.g, b.g, t));
    const bl = Math.round(lerp(a.b, b.b, t));
    return `rgb(${r}, ${g}, ${bl})`;
  }

  function rgba(hex, alpha) {
    const c = hexToRgb(hex);
    return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha})`;
  }

  const ZONES = [
    {
      id: 'paper-cut',
      index: 0,
      code: 'Z01',
      name: 'Paper Cut',
      minScore: 0,
      subtitle: 'Crisp acoustic woodwind transients & sharp origami hazards',
      bpm: 116,
      isLight: true,
      bg: '#F4F1EA',
      bgSecondary: '#EAE5DA',
      grid: '#1D2025',
      gridAlpha: 0.09,
      accent: '#0D7A78',
      accentSecondary: '#D97706',
      playerGlow: '#0D7A78',
      hazardRed: '#D93829',
      clipColor: '#7C2D12',
      packetColor: '#1E293B',
      orbColors: ['#0D7A78', '#2563EB', '#D97706'],
      noteColor: '#C2410C',
      waveformBg: '#1D2025',
      currentStrength: 0,
      corridorBias: 0.15,
      darknessLevel: 0,
      circuitMode: false,
      paperMode: true,
      hazardDensity: 1.0,
      // Minimalist crisp Dorian / minor pentatonic staccato palette
      scaleMidi: [62, 65, 67, 69, 72, 74, 77, 79]
    },
    {
      id: 'tight-squeeze',
      index: 1,
      code: 'Z02',
      name: 'Tight Squeeze',
      minScore: 250,
      subtitle: 'Uptempo neon corridors & syncopated electronic bass pulses',
      bpm: 136,
      isLight: false,
      bg: '#0C0818',
      bgSecondary: '#160E2B',
      grid: '#00F0FF',
      gridAlpha: 0.14,
      accent: '#00F0FF',
      accentSecondary: '#FF2A85',
      playerGlow: '#00F0FF',
      hazardRed: '#FF2957',
      clipColor: '#FF2A85',
      packetColor: '#B8FF2E',
      orbColors: ['#00F0FF', '#B8FF2E', '#FF2A85'],
      noteColor: '#FFE600',
      waveformBg: '#FF2A85',
      currentStrength: 0,
      corridorBias: 0.55,
      darknessLevel: 0,
      circuitMode: false,
      paperMode: false,
      hazardDensity: 1.25,
      // Phrygian dominant / driving minor tension
      scaleMidi: [57, 58, 61, 62, 64, 65, 67, 69, 72]
    },
    {
      id: 'immersion',
      index: 2,
      code: 'Z03',
      name: 'Immersion',
      minScore: 550,
      subtitle: 'Submerged bioluminescent currents & deep low-frequency swells',
      bpm: 88,
      isLight: false,
      bg: '#031120',
      bgSecondary: '#07223B',
      grid: '#29F2DF',
      gridAlpha: 0.12,
      accent: '#29F2DF',
      accentSecondary: '#5B8DEF',
      playerGlow: '#29F2DF',
      hazardRed: '#FF4E6A',
      clipColor: '#9D4EDD',
      packetColor: '#38BDF8',
      orbColors: ['#29F2DF', '#7BFCE6', '#5B8DEF'],
      noteColor: '#A7F3D0',
      waveformBg: '#29F2DF',
      currentStrength: 78,
      corridorBias: 0.2,
      darknessLevel: 0,
      circuitMode: false,
      paperMode: false,
      hazardDensity: 1.2,
      // Deep oceanic minor9 / suspended palette
      scaleMidi: [50, 55, 57, 60, 62, 64, 67, 69, 74]
    },
    {
      id: 'lights-out',
      index: 3,
      code: 'Z04',
      name: 'Lights Out',
      minScore: 900,
      subtitle: 'High-voltage darkness illuminated by rhythmic synth sonar pulses',
      bpm: 126,
      isLight: false,
      bg: '#030408',
      bgSecondary: '#090914',
      grid: '#B64DFF',
      gridAlpha: 0.16,
      accent: '#FFE600',
      accentSecondary: '#B64DFF',
      playerGlow: '#FFE600',
      hazardRed: '#FF2E4C',
      clipColor: '#B64DFF',
      packetColor: '#00E5FF',
      orbColors: ['#FFE600', '#00E5FF', '#B64DFF'],
      noteColor: '#FFFFFF',
      waveformBg: '#FFE600',
      currentStrength: 20,
      corridorBias: 0.28,
      darknessLevel: 0.88,
      circuitMode: false,
      paperMode: false,
      hazardDensity: 1.32,
      // High-voltage diminished / minor electroacoustic hits
      scaleMidi: [55, 58, 60, 61, 63, 67, 70, 72]
    },
    {
      id: 'liquid-compass',
      index: 4,
      code: 'Z05',
      name: 'Liquid Compass',
      minScore: 1300,
      subtitle: 'Luminous circuit-ocean finale with layered chords & brass swells',
      bpm: 142,
      isLight: false,
      bg: '#041622',
      bgSecondary: '#0B2838',
      grid: '#00F5D4',
      gridAlpha: 0.16,
      accent: '#FFC857',
      accentSecondary: '#00F5D4',
      playerGlow: '#00F5D4',
      hazardRed: '#FF4764',
      clipColor: '#FF5D8F',
      packetColor: '#FFC857',
      orbColors: ['#00F5D4', '#FFC857', '#FF5D8F'],
      noteColor: '#FFE066',
      waveformBg: '#FFC857',
      currentStrength: 62,
      corridorBias: 0.32,
      darknessLevel: 0,
      circuitMode: true,
      paperMode: false,
      hazardDensity: 1.45,
      // Uplifting Lydian wind-ensemble harmonic palette
      scaleMidi: [60, 62, 64, 66, 67, 69, 71, 72, 74, 76]
    }
  ];

  function getZoneIndexForScore(score, currentZoneIdx) {
    // Hysteresis buffer of 35 pts prevents rapid flickering near thresholds
    let idx = 0;
    for (let i = ZONES.length - 1; i >= 0; i--) {
      if (score >= ZONES[i].minScore) {
        idx = i;
        break;
      }
    }
    if (typeof currentZoneIdx === 'number' && idx < currentZoneIdx) {
      const floor = ZONES[currentZoneIdx].minScore - 35;
      if (score >= floor) {
        return currentZoneIdx;
      }
    }
    return idx;
  }

  function createInterpolatedTheme(zoneA, zoneB, t) {
    const clamped = Math.max(0, Math.min(1, t));
    return {
      bg: lerpColor(zoneA.bg, zoneB.bg, clamped),
      bgSecondary: lerpColor(zoneA.bgSecondary, zoneB.bgSecondary, clamped),
      grid: lerpColor(zoneA.grid, zoneB.grid, clamped),
      gridAlpha: lerp(zoneA.gridAlpha, zoneB.gridAlpha, clamped),
      accent: lerpColor(zoneA.accent, zoneB.accent, clamped),
      accentSecondary: lerpColor(zoneA.accentSecondary, zoneB.accentSecondary, clamped),
      playerGlow: lerpColor(zoneA.playerGlow, zoneB.playerGlow, clamped),
      hazardRed: lerpColor(zoneA.hazardRed, zoneB.hazardRed, clamped),
      clipColor: lerpColor(zoneA.clipColor, zoneB.clipColor, clamped),
      packetColor: lerpColor(zoneA.packetColor, zoneB.packetColor, clamped),
      noteColor: lerpColor(zoneA.noteColor, zoneB.noteColor, clamped),
      waveformBg: lerpColor(zoneA.waveformBg, zoneB.waveformBg, clamped),
      currentStrength: lerp(zoneA.currentStrength, zoneB.currentStrength, clamped),
      darknessLevel: lerp(zoneA.darknessLevel, zoneB.darknessLevel, clamped),
      paperWeight: lerp(zoneA.paperMode ? 1 : 0, zoneB.paperMode ? 1 : 0, clamped),
      circuitWeight: lerp(zoneA.circuitMode ? 1 : 0, zoneB.circuitMode ? 1 : 0, clamped),
      isLight: clamped < 0.5 ? zoneA.isLight : zoneB.isLight
    };
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  WaveformIO.Zones = {
    ZONES,
    hexToRgb,
    lerp,
    lerpColor,
    rgba,
    getZoneIndexForScore,
    createInterpolatedTheme,
    midiToFreq
  };
})(window);
