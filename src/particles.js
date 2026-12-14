/**
 * Dust and rain on a fixed canvas behind the interface.
 *
 * The field is a noir weather bed, not decoration over text: motes drift down and
 * a few short streaks fall with them, all in one grey, never brighter than the
 * subtitles. With reduced motion on, one still frame is drawn and nothing moves.
 */
const MOTES = 70;
const STREAKS = 14;
const DUST = 'rgba(232, 232, 232, 0.34)';
const RAIN = 'rgba(232, 232, 232, 0.13)';

export function startField(canvas, { reduceMotion = false } = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const motes = [];
  const streaks = [];
  let width = 0;
  let height = 0;

  for (let i = 0; i < MOTES; i += 1) {
    motes.push({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 6,
      vy: 4 + Math.random() * 14,
      r: 0.5 + Math.random() * 1.1,
      a: 0.25 + Math.random() * 0.55
    });
  }
  for (let i = 0; i < STREAKS; i += 1) {
    streaks.push({ x: Math.random(), y: Math.random(), len: 10 + Math.random() * 26, v: 60 + Math.random() * 90 });
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = 1;
    ctx.strokeStyle = RAIN;
    for (const streak of streaks) {
      const x = streak.x * width;
      const y = streak.y * height;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - streak.len * 0.18, y + streak.len);
      ctx.stroke();
    }
    for (const mote of motes) {
      ctx.globalAlpha = mote.a;
      ctx.fillStyle = DUST;
      ctx.beginPath();
      ctx.arc(mote.x * width, mote.y * height, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // One clock for the whole field, so a small screen and a TV fall at one speed.
  let previous = 0;
  function step(now) {
    const seconds = previous ? Math.min(0.1, (now - previous) / 1000) : 0;
    previous = now;
    for (const mote of motes) {
      mote.x += (mote.vx * seconds) / Math.max(width, 1);
      mote.y += (mote.vy * seconds) / Math.max(height, 1);
      if (mote.y > 1) {
        mote.y = 0;
        mote.x = Math.random();
      }
      if (mote.x < 0) mote.x = 1;
      if (mote.x > 1) mote.x = 0;
    }
    for (const streak of streaks) {
      streak.y += (streak.v * seconds) / Math.max(height, 1);
      if (streak.y > 1) {
        streak.y = -0.05;
        streak.x = Math.random();
      }
    }
    draw();
    requestAnimationFrame(step);
  }

  resize();
  window.addEventListener('resize', resize);
  if (!reduceMotion) requestAnimationFrame(step);
}
