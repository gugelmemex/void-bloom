// Every sound is synthesised with WebAudio — short oscillator blips and filtered noise, no
// audio files, so the game stays fully offline. The context is created lazily on the first
// user gesture (a browser rule), and every call is safe before that: it simply stays silent.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let lastShotAt = 0;

  function ensure() {
    if (ctx !== null) return true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.32;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
      return false;
    }
    return true;
  }

  function tone(freqFrom, freqTo, seconds, type, volume, delay = 0) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), t0 + seconds);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  function noise(seconds, volume, cutoff) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime;
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    source.connect(filter).connect(gain).connect(master);
    source.start(t0);
  }

  return {
    /** Call from any click or keypress so the context may start. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') void ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
    shot() {
      const now = performance.now();
      if (now - lastShotAt < 45) return;
      lastShotAt = now;
      tone(880, 320, 0.08, 'square', 0.05);
    },
    hit() {
      tone(300, 140, 0.06, 'triangle', 0.08);
    },
    explosion(big = false) {
      noise(big ? 0.5 : 0.22, big ? 0.5 : 0.22, big ? 900 : 1400);
      tone(big ? 160 : 220, 40, big ? 0.45 : 0.2, 'sine', big ? 0.4 : 0.18);
    },
    hurt() {
      tone(420, 60, 0.4, 'sawtooth', 0.3);
      noise(0.35, 0.3, 700);
    },
    power() {
      tone(520, 520, 0.07, 'square', 0.12);
      tone(660, 660, 0.07, 'square', 0.12, 0.07);
      tone(880, 880, 0.12, 'square', 0.12, 0.14);
    },
    wave() {
      tone(392, 392, 0.09, 'triangle', 0.14);
      tone(587, 587, 0.14, 'triangle', 0.14, 0.09);
    },
    over() {
      tone(392, 392, 0.18, 'triangle', 0.2);
      tone(311, 311, 0.18, 'triangle', 0.2, 0.18);
      tone(262, 196, 0.42, 'triangle', 0.2, 0.36);
    },
  };
}
