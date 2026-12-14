// Control Strip music player.
// Track: "Takeoff for Combat" by Spring Spring, made in 0CC-FamiTracker (NES 2A03),
// from https://opengameart.org/content/aeitia-pd-famitracker-chiptune-dump, used under CC0.
// Self-hosted in assets/music/. Nothing loads until the visitor presses play; never autoplays.
// Decoded with Web Audio so the loop is gapless.

const strip = document.querySelector('.control-strip');
if (strip && 'AudioContext' in window) {
  const btn = strip.querySelector('.cs-play');
  const vol = strip.querySelector('.cs-volume');
  const base = new URL('./music/takeoff-for-combat', import.meta.url).href;
  let ctx, gain, loading;
  strip.hidden = false;

  const setPlaying = (on) => {
    strip.classList.toggle('is-playing', on);
    btn.setAttribute('aria-label', on ? 'Pause music' : 'Play music');
    btn.textContent = on ? '❚❚' : '▶';
  };

  const start = async () => {
    ctx = new AudioContext();
    gain = ctx.createGain();
    gain.gain.value = Number(vol.value);
    gain.connect(ctx.destination);
    const ogg = new Audio().canPlayType('audio/ogg; codecs="vorbis"');
    const res = await fetch(`${base}.${ogg ? 'ogg' : 'mp3'}`);
    if (!res.ok) throw new Error(`music: ${res.status}`);
    const buf = await ctx.decodeAudioData(await res.arrayBuffer());
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(gain);
    src.start();
  };

  // The button follows what the visitor asked for; the UI reflects whether audio actually runs.
  btn.addEventListener('click', async () => {
    const wantPlay = !strip.classList.contains('is-playing');
    try {
      btn.disabled = true;
      loading ??= start();
      await loading;
      if (wantPlay) await ctx.resume();
      else await ctx.suspend();
    } catch (err) {
      console.warn(err);
      // forget the failed attempt, so the next click tries again
      ctx?.close();
      ctx = gain = loading = undefined;
    } finally {
      btn.disabled = false;
    }
    setPlaying(ctx?.state === 'running');
  });

  vol.addEventListener('input', () => {
    if (gain) gain.gain.setTargetAtTime(Number(vol.value), ctx.currentTime, 0.02);
  });
}
