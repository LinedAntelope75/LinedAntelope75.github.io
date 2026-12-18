# WAVEFORM.IO

**Play Online:** https://linedantelope75.github.io/

**WAVEFORM.IO** is an electroacoustic `.io` arcade game built with HTML5 Canvas, CSS, JavaScript, and the Web Audio API. It connects composer **Alex Shapiro's** electroacoustic wind music with computer engineering, real-time digital signal processing (DSP), and gaming hardware limits.

---

## How to Play (Tutorial)

### 1. Getting Started
1. Open **[WAVEFORM.IO](https://linedantelope75.github.io/)**.
2. On the start screen, choose any of the **5 Musical Zones** (`Paper Cut`, `Tight Squeeze`, `Immersion`, `Lights Out`, or `Liquid Compass`) to preview its palette and jump directly into that tier—or start from **Z01 • Paper Cut (`0+ pts`)** to experience the full musical progression.
3. Click **ENTER SIGNAL STREAM** (or press `Enter`) to start the real-time Web Audio synthesizer and enter the arena.

### 2. Controls
| Action | Input |
| :--- | :--- |
| **Steer Sound Wave** | Move **Mouse** cursor, or press **WASD** / **Arrow Keys** |
| **Overclock Boost** | Hold **Left Click**, **Spacebar**, or **Left Shift** |
| **Mute / Unmute Audio** | Press **M** or click the **AUDIO ON / MUTED** button |
| **Instant Restart** | Press **R** or **Enter** on the Game Over screen |

### 3. Objective & Scoring
- **Collectibles**:
  - **Glowing Frequency Orbs**: Grant `+12` to `+20` **Sample Rate Score**, restore `+1.8%` Wave Integrity, and trigger scale-quantized synth chimes.
  - **Musical Note Nodes** (`♪` / `♫` inside spinning halos): Grant `+42` **Sample Rate Score**, restore `+6%` Wave Integrity, and vent `-12%` **Thermal Load** as a cooling bonus.
- **Wave Growth**: As your Sample Rate Score climbs, your glowing acoustic wave trail grows longer.
- **Live Competition**: Race against **8 autonomous AI bot waveforms** across the infinite scrolling arena to climb to `#1` on the top-right **Active Waveforms** leaderboard. If a bot runs out of integrity on hazards, it shatters into a burst of collectible orbs.

### 4. Overclock Boost & Hardware Telemetry HUD
The top-left engineering console monitors your waveform's live DSP and hardware telemetry:
- **Sample Rate Score**: Your current score and progression toward the next musical zone.
- **Wave Integrity (`0–100%`)**: Your health. If it reaches `0%`, transmission halts (**Game Over**).
- **CPU / Audio Buffer Load (`%`)**: Simulated DSP load that rises with your speed, active particle bursts, Web Audio energy, and zone complexity.
- **Thermal Load (`0–100%`)**: Rises while holding **Overclock Boost**. If it hits `100%`, a **THERMAL THROTTLE** cooldown engages (`2.6s` boost lockout and reduced speed) until your hardware cools down.
- **FPS & Mini Spectrum**: Real-time frame rate readout and a 12-band frequency visualizer driven by the Web Audio `AnalyserNode`.

### 5. Hazards to Avoid
- **Latency Spike Walls** *(Jagged red barriers)*: Moving barriers (and pulsing parallel corridors in *Tight Squeeze*) that deal **`-28%` Wave Integrity** on impact and trigger screen shake.
- **Signal Clipping Zones** *(Pulsing static distortion fields)*: Touching these continuously shrinks your **Sample Rate Score** (`-48 pts/sec`) and drains integrity (`-11%/sec`) with static distortion feedback.
- **Packet Loss Gaps** *(Glitching dark void rifts)*: Deal **`-22%` Wave Integrity**, subtract `15` points, and briefly fragment your wave trail into broken data packets.

---

## How WAVEFORM.IO Links to Composer Alex Shapiro

### Electroacoustic Wind Music Meets Silicon Limits
Composer **Alex Shapiro** is renowned for pioneering **electroacoustic wind band music**—works in which live acoustic wind instruments (flute, oboe, clarinet, bassoon, saxophone, horn, and tuba) perform in tight synchronization with prerecorded electronic audio tracks, oceanic soundscapes, and rhythmic pulses.

**WAVEFORM.IO** turns that musical philosophy into an interactive system:
- **Live Acoustic Wave + Electronic Track**: You control a living acoustic waveform gliding through a digital ocean while a zero-asset **Web Audio API** synthesizer generates the accompanying electronic and wind-inspired track in real time.
- **Audio-Reactive Visual Engine**: The procedural synth routes through a Web Audio `AnalyserNode`, causing the background oscilloscope trace, arena grid, and player waveform glow to pulse in lockstep with live bass, mid, and high frequencies.
- **Woodwind & Brass DSP Bots**: Your 8 AI rivals—`OBOE_DSP`, `FLUTE_FFT`, `CLARINET_IRQ`, `BASSOON_BUS`, `SAX_DMA`, `HORN_PLL`, `PICCOLO_CLK`, and `TUBA_DAC`—symbolize acoustic wind instruments paired directly with classic computer engineering subsystems (DSP, FFT, IRQ, Bus, DMA, PLL, Clock, and DAC).

### The 5 Dynamic Musical Zones (Inspired by Alex Shapiro's Works)
As your Sample Rate Score crosses each threshold, the palette, hazard behavior, physics, and synthesized music smoothly morph across five themed zones:

| Zone | Score | Tempo | Musical & Visual Link |
| :--- | :---: | :---: | :--- |
| **Z01 • Paper Cut** | `0+ pts` | `116 BPM` | Minimalist crisp off-white drafting paper and charcoal ink aesthetic. Sharp geometric paper-slice hazards pair with dry percussive filtered-noise "paper cut" clicks and staccato woodwind-like synth bursts. |
| **Z02 • Tight Squeeze** | `250+ pts` | `136 BPM` | High-contrast neon grid featuring pulsing parallel Latency Spike corridors that constrict and expand over a driving uptempo electronic bass pulse and syncopated hits. |
| **Z03 • Immersion** | `550+ pts` | `88 BPM` | Deep-ocean midnight blue and bioluminescent cyan palette. Slow, heavy low-frequency swells and underwater flow currents gently push your waveform through the arena. |
| **Z04 • Lights Out** | `900+ pts` | `126 BPM` | Pitch-black high-voltage arena where hazards stay dimmed in darkness until rhythmic synth hits from the audio scheduler trigger expanding **sonar light pulses** that illuminate the screen. |
| **Z05 • Liquid Compass** | `1300+ pts` | `142 BPM` | Open-ocean currents merge with glowing circuit-board PCB traces, driving undulating arpeggios, layered harmonic chords, and high-speed brass-inspired synth swells. |

---

## Project Architecture & Running Locally

Everything runs directly in any modern browser with **zero external audio files, build tools, or backend servers** required:

```text
├── index.html       # Single-page layout, Telemetry HUD, Leaderboard, Start & Game Over overlays
├── styles.css       # Responsive adaptive light/dark engineering HUD themes
└── js/
    ├── zones.js     # 5 musical zone definitions, palettes, scales, and smooth theme interpolation
    ├── audio.js     # Procedural Web Audio API synthesizer, lookahead scheduler, and AnalyserNode
    ├── entities.js  # Wave spine physics, 8 AI bots, orbs/notes, ocean currents, and 3 hazard types
    ├── renderer.js  # 60+ FPS Canvas renderer, oscilloscope backdrop, and Lights Out sonar veil
    └── game.js      # Main game loop, steering/boost inputs, telemetry calculations, and state flow
```

To run locally, clone the repository and open `index.html` directly in your browser (or serve it with any static file server).
