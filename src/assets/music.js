// "Quiet Hours": an original, calm 8-bit theme, rendered through an emulation of the NES sound chip
// (2A03 APU): two pulse channels, a 4-bit stepped triangle, an LFSR noise channel and the chip's
// non-linear mixer. No filters, reverb or smoothing beyond the console's own output stage.
// No audio files, no network, no storage. Rendered on first play, then looped.

const CPU = 1789773; // NES CPU clock (NTSC), Hz
const SR = 44100;
const BPM = 80;
const STEP = 60 / BPM / 4; // 16th note, seconds

// ---------- the song (an original composition) ----------

// Chord tones in the broken-chord register; bass plays the root an octave below the first tone.
const CH = {
  Fmaj7: [53, 57, 60, 64],
  Em7: [52, 55, 59, 62],
  Dm7: [50, 53, 57, 60],
  Cmaj7: [48, 52, 55, 59],
  Bbmaj7: [46, 50, 53, 57],
  Am7: [45, 48, 52, 55],
  Gm7: [43, 46, 50, 53],
  Csus: [48, 53, 55, 60],
};

// Melody bars: { step: midi }, 0 = rest. A note lasts until the next entry or the end of the bar.
const SECTIONS = [
  {
    name: 'A',
    chords: ['Fmaj7', 'Em7', 'Dm7', 'Cmaj7', 'Bbmaj7', 'Am7', 'Gm7', 'Csus'],
    melody: [
      { 0: 76, 6: 74, 8: 72, 14: 69 },
      { 0: 71, 4: 74, 8: 76, 12: 79 },
      { 0: 77, 6: 76, 8: 74, 12: 72 },
      { 0: 71, 8: 67 },
      { 0: 74, 4: 77, 8: 81, 14: 79 },
      { 0: 76, 6: 72, 8: 74, 12: 76 },
      { 0: 77, 4: 74, 8: 70, 12: 72 },
      { 0: 72, 12: 0 },
    ],
    shaker: true,
  },
  {
    name: "A'",
    chords: ['Fmaj7', 'Em7', 'Dm7', 'Cmaj7', 'Bbmaj7', 'Am7', 'Gm7', 'Csus'],
    melody: [
      { 0: 76, 6: 74, 8: 72, 14: 69 },
      { 0: 71, 4: 74, 8: 76, 12: 79 },
      { 0: 77, 6: 76, 8: 74, 12: 72 },
      { 0: 71, 4: 72, 8: 74, 12: 76 },
      { 0: 77, 8: 76 },
      { 0: 74, 6: 72, 8: 69 },
      { 0: 70, 4: 72, 8: 74, 12: 77 },
      { 0: 76, 12: 0 },
    ],
    shaker: true,
  },
  {
    name: 'B',
    chords: ['Dm7', 'Am7', 'Bbmaj7', 'Fmaj7', 'Gm7', 'Am7', 'Bbmaj7', 'Csus'],
    melody: [
      { 0: 69, 8: 72 },
      { 0: 76, 8: 72 },
      { 0: 74, 8: 77 },
      { 0: 76 },
      { 0: 74, 8: 70 },
      { 0: 72, 8: 69 },
      { 0: 74, 8: 77, 12: 79 },
      { 0: 79, 8: 0 },
    ],
    shaker: false,
  },
];
const ORDER = [0, 1, 2, 0]; // A A' B A, then loop

const BROKEN = [0, 2, 1, 3, 2, 1, 3, 2]; // chord-tone order for the 8th-note broken chords

// ---------- APU emulation ----------

const DUTY = [
  [0, 1, 0, 0, 0, 0, 0, 0], // 12.5%
  [0, 1, 1, 0, 0, 0, 0, 0], // 25%
  [0, 1, 1, 1, 1, 0, 0, 0], // 50%
];
const TRI = Array.from({ length: 32 }, (_, i) => (i < 16 ? 15 - i : i - 16));
const NOISE_PERIOD = [4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068];

const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
// Real pitch on the chip comes from an 11-bit divider, so notes are slightly off equal temperament.
const pulseHz = (hz) => CPU / (16 * Math.round(CPU / (16 * hz)));
const triHz = (hz) => CPU / (32 * Math.round(CPU / (32 * hz)));

function buildEvents() {
  const lead = [];
  const harm = [];
  const bass = [];
  const shaker = [];
  let bar = 0;
  for (const idx of ORDER) {
    const sec = SECTIONS[idx];
    sec.chords.forEach((name, b) => {
      const t0 = (bar + b) * 16 * STEP;
      const tones = CH[name];
      // lead: entries until the next entry
      const line = sec.melody[b];
      const keys = Object.keys(line).map(Number).sort((x, y) => x - y);
      keys.forEach((k, j) => {
        if (!line[k]) return;
        const end = j + 1 < keys.length ? keys[j + 1] : 16;
        lead.push({ t: t0 + k * STEP, dur: (end - k) * STEP - 0.02, midi: line[k] });
      });
      // broken chords on 8ths
      for (let e = 0; e < 8; e++) {
        harm.push({ t: t0 + e * 2 * STEP, dur: 2 * STEP - 0.01, midi: tones[BROKEN[e]] });
      }
      // bass: root, then the fifth on beat 3
      bass.push({ t: t0, dur: 8 * STEP - 0.02, midi: tones[0] - 12 });
      bass.push({ t: t0 + 8 * STEP, dur: 8 * STEP - 0.02, midi: tones[0] - 5 });
      // shaker on the off-beats
      if (sec.shaker) for (const s of [2, 6, 10, 14]) shaker.push({ t: t0 + s * STEP, dur: 0.06 });
    });
    bar += sec.chords.length;
  }
  return { lead, harm, bass, shaker, seconds: bar * 16 * STEP };
}

// NES volume envelope: start at `vol`, drop one step every (period + 1) quarter-frames (240 Hz), down to `floor`.
const envelope = (tRel, vol, period, floor) => Math.max(floor, vol - Math.floor((tRel * 240) / (period + 1)));

function renderPulse(out, notes, { duty, vol, period, floor, vibrato }) {
  for (const n of notes) {
    const base = pulseHz(midiHz(n.midi));
    const s0 = Math.floor(n.t * SR);
    const s1 = Math.min(out.length, Math.floor((n.t + n.dur) * SR));
    let phase = 0;
    for (let s = s0; s < s1; s++) {
      const tRel = (s - s0) / SR;
      let hz = base;
      if (vibrato && tRel > 0.35) {
        // tracker-style vibrato: pitch changes once per frame (60 Hz), not smoothly
        const frame = Math.floor(tRel * 60);
        hz = pulseHz(base * 2 ** ((Math.sin(frame * 0.55) * 12) / 1200));
      }
      phase += hz / SR;
      const bit = DUTY[duty][Math.floor(phase * 8) % 8];
      out[s] = bit ? envelope(tRel, vol, period, floor) : 0;
    }
  }
}

function renderTriangle(out, notes) {
  let phase = 0;
  let last = 0;
  let k = 0;
  for (let s = 0; s < out.length; s++) {
    const t = s / SR;
    while (k < notes.length && t >= notes[k].t + notes[k].dur) k++;
    const n = notes[k];
    if (n && t >= n.t) {
      phase += triHz(midiHz(n.midi)) / SR;
      last = TRI[Math.floor(phase * 32) % 32];
    }
    out[s] = last; // the real triangle holds its level when halted
  }
}

function renderNoise(out, hits, { period, vol, decay }) {
  let lfsr = 1;
  let acc = 0;
  const rate = CPU / NOISE_PERIOD[period];
  let k = 0;
  for (let s = 0; s < out.length; s++) {
    acc += rate / SR;
    while (acc >= 1) {
      const fb = (lfsr & 1) ^ ((lfsr >> 1) & 1);
      lfsr = (lfsr >> 1) | (fb << 14);
      acc -= 1;
    }
    const t = s / SR;
    while (k < hits.length && t >= hits[k].t + hits[k].dur) k++;
    const h = hits[k];
    if (h && t >= h.t) out[s] = lfsr & 1 ? 0 : envelope(t - h.t, vol, decay, 0);
  }
}

export function renderSong() {
  const ev = buildEvents();
  const N = Math.ceil(ev.seconds * SR);
  const p1 = new Uint8Array(N);
  const p2 = new Uint8Array(N);
  const tri = new Uint8Array(N);
  const noi = new Uint8Array(N);

  renderPulse(p1, ev.lead, { duty: 2, vol: 8, period: 9, floor: 5, vibrato: true }); // soft, hollow 50% lead
  renderPulse(p2, ev.harm, { duty: 1, vol: 5, period: 2, floor: 1, vibrato: false }); // plucked 25% broken chords
  renderTriangle(tri, ev.bass);
  renderNoise(noi, ev.shaker, { period: 3, vol: 3, decay: 1 });

  // the APU's non-linear mixer, then the console's ~90 Hz high-pass output stage
  const pcm = new Float32Array(N);
  const rc = 1 / (2 * Math.PI * 90);
  const a = rc / (rc + 1 / SR);
  let xPrev = 0;
  let yPrev = 0;
  for (let s = 0; s < N; s++) {
    const p = p1[s] + p2[s];
    const pulseOut = p ? 95.88 / (8128 / p + 100) : 0;
    const tnd = tri[s] / 8227 + noi[s] / 12241;
    const tndOut = tnd ? 159.79 / (1 / tnd + 100) : 0;
    const x = pulseOut + tndOut;
    const y = a * (yPrev + x - xPrev);
    xPrev = x;
    yPrev = y;
    pcm[s] = y * 1.4;
  }
  return { pcm, sampleRate: SR, seconds: ev.seconds };
}

// ---------- the Control Strip ----------

const strip = typeof document !== 'undefined' && document.querySelector('.control-strip');
if (strip && 'AudioContext' in window) {
  const btn = strip.querySelector('.cs-play');
  const vol = strip.querySelector('.cs-volume');
  let ctx, gain;
  strip.hidden = false;

  const setPlaying = (on) => {
    strip.classList.toggle('is-playing', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Pause music' : 'Play music');
    btn.textContent = on ? '❚❚' : '▶';
  };

  const start = () => {
    ctx = new AudioContext();
    gain = ctx.createGain();
    gain.gain.value = Number(vol.value);
    gain.connect(ctx.destination);
    const { pcm, sampleRate } = renderSong();
    const buf = ctx.createBuffer(1, pcm.length, sampleRate);
    buf.copyToChannel(pcm, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(gain);
    src.start();
  };

  // The button follows what the visitor asked for; the UI reflects whether audio actually runs.
  btn.addEventListener('click', async () => {
    const wantPlay = !strip.classList.contains('is-playing');
    if (!ctx) start();
    if (wantPlay) await ctx.resume();
    else await ctx.suspend();
    setPlaying(ctx.state === 'running');
  });

  vol.addEventListener('input', () => {
    if (gain) gain.gain.setTargetAtTime(Number(vol.value), ctx.currentTime, 0.02);
  });
}
