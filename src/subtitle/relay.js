/**
 * Local relay: the pairing code and the message a display client receives.
 *
 * The transport is a browser API (BroadcastChannel), so everything that decides
 * whether a code is valid, what one mirrored line carries and what a client may
 * accept lives here, where it can be tested without a browser.
 */

export const CODE_LENGTH = 6;
/** No 0/O or 1/I: a code is read aloud and typed on a TV remote. */
export const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const LIMITS = { text: 500, items: 8, seq: 100000 };

/** Uppercases a typed code and drops the separators people add (AB-12 34). */
export function normalizeCode(value) {
  return String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function isValidCode(value) {
  const code = normalizeCode(value);
  if (code.length !== CODE_LENGTH) return false;
  return Array.from(code).every((character) => ALPHABET.includes(character));
}

export function createCode(random = Math.random) {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    const index = Math.min(ALPHABET.length - 1, Math.floor(random() * ALPHABET.length));
    code += ALPHABET[Math.max(0, index)];
  }
  return code;
}

/** The channel name for a code, or null when the code cannot be paired. */
export function channelName(value) {
  const code = normalizeCode(value);
  return isValidCode(code) ? `petrosub.sub.${code}` : null;
}

/** One translated line, as the display client receives it. */
export function mirrorMessage({
  code,
  seq = 1,
  source = '',
  target = '',
  lang = 'fa',
  engine = '',
  at = Date.now()
} = {}) {
  return {
    v: 1,
    code: normalizeCode(code),
    seq: Math.min(LIMITS.seq, Math.max(1, Math.trunc(Number(seq) || 1))),
    source: String(source).slice(0, LIMITS.text),
    target: String(target).slice(0, LIMITS.text),
    lang: String(lang).slice(0, 8),
    engine: String(engine).slice(0, 24),
    at: Math.max(0, Math.trunc(Number(at) || 0))
  };
}

/** A client accepts a message only when every field is one this build sends. */
export function validateMirror(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.v !== 1) return false;
  if (!isValidCode(payload.code)) return false;
  if (!Number.isInteger(payload.seq) || payload.seq < 1) return false;
  if (typeof payload.source !== 'string' || typeof payload.target !== 'string') return false;
  if (!payload.source.trim() && !payload.target.trim()) return false;
  if (payload.source.length > LIMITS.text || payload.target.length > LIMITS.text) return false;
  return true;
}

/**
 * A display accepts a mirrored line only when the message is well formed *and*
 * names the room it joined. Without the second check, a window open on one code
 * would draw the subtitles of another session on the same browser.
 */
export function acceptsMirror(payload, code) {
  if (!validateMirror(payload)) return false;
  return normalizeCode(payload.code) === normalizeCode(code);
}
