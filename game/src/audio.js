// Synthesised sound: no audio files. A low engine hum whose pitch follows
// the throttle, wind noise that grows with speed, a chime for each target,
// a thud for touchdown and a beep for warnings. Starts on first input,
// because browsers will not play audio before a gesture.
export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let windSource = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      // Engine: two detuned saws through a lowpass, like a small piston.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'sawtooth';
      engineOsc2.frequency.value = 55 * 1.5 + 1;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineOsc2.start();
      engineOsc.userData = { second: engineOsc2 };
      // Wind: looped noise through a bandpass.
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      windSource = ctx.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 500;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSource.start();
      started = true;
    } catch {
      started = false;
    }
  }

  function resume() {
    ensure();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function update(throttle, speed, stalled) {
    if (!started || !ctx) return;
    const t = ctx.currentTime;
    const target = muted ? 0 : 0.05 + throttle * 0.11;
    engineGain.gain.setTargetAtTime(target, t, 0.1);
    engineOsc.frequency.setTargetAtTime(48 + throttle * 68, t, 0.1);
    engineOsc.userData.second.frequency.setTargetAtTime(72 + throttle * 102, t, 0.1);
    windGain.gain.setTargetAtTime(muted ? 0 : Math.min(0.16, speed * 0.0022), t, 0.15);
    windFilter.frequency.setTargetAtTime(300 + speed * 9, t, 0.15);
    if (stalled && !muted) beep(880, 0.09, 0.12);
  }

  function tone(freq, seconds, type = 'sine', volume = 0.2, when = 0) {
    if (!started || !ctx || muted) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  function chime() {
    tone(880, 0.35, 'sine', 0.25);
    tone(1318, 0.4, 'sine', 0.2, 0.09);
  }

  function thud() {
    tone(70, 0.25, 'sine', 0.5);
    tone(140, 0.18, 'triangle', 0.25, 0.02);
  }

  function beep(freq = 660, seconds = 0.12, volume = 0.15) {
    tone(freq, seconds, 'square', volume);
  }

  function fanfare() {
    [523, 659, 784, 1046].forEach((freq, i) => tone(freq, 0.5, 'triangle', 0.22, i * 0.13));
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  return { ensure, resume, update, chime, thud, beep, fanfare, toggleMute };
}
