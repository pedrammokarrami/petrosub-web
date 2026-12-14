/**
 * The ambient bed of the setup screen: rain, a low drone and a slow note.
 *
 * Nothing is loaded. Every sound is built here from an oscillator and a noise
 * buffer, so the app ships no audio file and borrows no tune. It starts only on
 * a tap (a browser gives no sound before one), it is muted by default, and it is
 * stopped the moment the live screen opens, so it never speaks over the game.
 */
/** A1, C2, D2, E2: the four notes the bed moves between. */
const NOTES = [55, 65.41, 73.42, 82.41];
const MASTER = 0.6;

export function createAmbient() {
  let context = null;
  let master = null;
  let rain = null;
  let drone = null;
  let timer = null;
  let level = 0.5;
  let running = false;

  function scheduleNote() {
    if (!context || !master || !running) return;
    const gap = 6000 + Math.random() * 9000;
    timer = setTimeout(() => {
      if (!context || !master || !running) return;
      const now = context.currentTime;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = NOTES[Math.floor(Math.random() * NOTES.length)];
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.4);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 4.2);
      oscillator.connect(gain).connect(master);
      oscillator.start(now);
      oscillator.stop(now + 4.4);
      scheduleNote();
    }, gap);
  }

  function build() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return false;
    context = new Audio();
    master = context.createGain();
    master.gain.value = level * MASTER;
    master.connect(context.destination);

    // Rain: two seconds of noise, looped and filtered until it is a drizzle.
    const frames = Math.floor(context.sampleRate * 2);
    const buffer = context.createBuffer(1, frames, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * 0.6;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;
    rain = context.createGain();
    rain.gain.value = 0.09;
    source.connect(filter).connect(rain).connect(master);
    source.start();

    // A low drone under the rain, breathing very slowly.
    drone = context.createGain();
    drone.gain.value = 0.05;
    const breath = context.createOscillator();
    const depth = context.createGain();
    breath.type = 'sine';
    breath.frequency.value = 0.06;
    depth.gain.value = 0.025;
    breath.connect(depth).connect(drone.gain);
    for (const frequency of [55, 82.41]) {
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      oscillator.connect(drone);
      oscillator.start();
    }
    drone.connect(master);
    breath.start();
    return true;
  }

  return {
    isOn: () => running,
    volume: () => level,
    /** Starts the bed; the call must come from a tap, as a browser requires. */
    start(value = level) {
      level = Math.min(1, Math.max(0, Number(value) || 0));
      if (running) {
        this.setVolume(level);
        return;
      }
      try {
        if (!context && !build()) return;
        if (context.state === 'suspended') context.resume().catch(() => {});
        running = true;
        this.setVolume(level);
        scheduleNote();
      } catch (error) {
        /* no audio here: the page stays silent, and says nothing it did not do */
        running = false;
      }
    },
    setVolume(value) {
      level = Math.min(1, Math.max(0, Number(value) || 0));
      if (master) master.gain.setTargetAtTime(level * MASTER, context.currentTime, 0.1);
    },
    stop() {
      running = false;
      clearTimeout(timer);
      timer = null;
      if (rain) rain.gain.value = 0;
      const closing = context;
      context = null;
      master = null;
      rain = null;
      drone = null;
      if (closing) closing.close().catch(() => {});
    }
  };
}
