/**
 * Local session manager: one device hosts the session, with no server behind it.
 *
 * A pure state machine, so the panel can render it and a test can drive it
 * without a browser. The phases are the honest lifecycle of one subtitle pass:
 * capture, read, translate, show.
 */

export const PHASES = ['idle', 'capturing', 'reading', 'translating', 'showing', 'paused', 'error'];

/** Which event each phase accepts. Anything else leaves the session untouched. */
const ALLOWED = {
  idle: ['begin', 'fail'],
  capturing: ['frame', 'pause', 'stop', 'fail'],
  reading: ['cues', 'pause', 'stop', 'fail'],
  translating: ['shown', 'pause', 'stop', 'fail'],
  showing: ['frame', 'pause', 'stop', 'fail'],
  paused: ['resume', 'stop'],
  error: ['begin', 'stop']
};

const count = (value) => Math.max(0, Math.trunc(Number(value) || 0));

export function createSession(overrides = {}) {
  return {
    phase: 'idle',
    startedAt: null,
    updatedAt: null,
    frames: 0,
    cues: 0,
    shown: 0,
    dropped: 0,
    errors: 0,
    error: null,
    resumeTo: null,
    ...overrides
  };
}

/** Applies one event. An event the current phase does not accept changes nothing. */
export function reduceSession(session, event, now = Date.now()) {
  const type = String(event?.type ?? '');
  if (!(ALLOWED[session.phase] || []).includes(type)) return session;
  const next = { ...session, updatedAt: now };

  switch (type) {
    case 'begin':
      return { ...next, phase: 'capturing', startedAt: now, error: null, resumeTo: null };
    case 'frame':
      return { ...next, phase: 'reading', frames: next.frames + 1 };
    case 'cues':
      return {
        ...next,
        phase: 'translating',
        cues: next.cues + count(event.count),
        dropped: next.dropped + count(event.dropped)
      };
    case 'shown':
      return { ...next, phase: 'showing', shown: next.shown + count(event.count) };
    case 'pause':
      return {
        ...next,
        phase: 'paused',
        resumeTo: next.phase === 'showing' ? 'showing' : 'capturing'
      };
    case 'resume':
      return { ...next, phase: next.resumeTo || 'capturing', resumeTo: null };
    case 'fail':
      return {
        ...next,
        phase: 'error',
        errors: next.errors + 1,
        error: String(event.code || 'unknown')
      };
    case 'stop':
      return createSession({
        startedAt: next.startedAt,
        updatedAt: now,
        frames: next.frames,
        cues: next.cues,
        shown: next.shown,
        dropped: next.dropped,
        errors: next.errors
      });
    default:
      return session;
  }
}

/** True while the session is doing something, so the panel can show a stop button. */
export function isSessionActive(session) {
  return session.phase !== 'idle' && session.phase !== 'error';
}

/** What the panel reports, and nothing beyond what the counters prove. */
export function sessionSummary(session) {
  return {
    phase: session.phase,
    frames: session.frames,
    cues: session.cues,
    shown: session.shown,
    dropped: session.dropped,
    errors: session.errors,
    error: session.error
  };
}
