/**
 * OCR text to subtitle cues.
 *
 * Pure functions: no DOM, no network, no timers. The rules come from what an
 * on-screen OCR pass really returns — wrapped lines, box outlines, HUD numbers
 * and the same line jittering between two frames — so the OCR engine itself can
 * stay a thin adapter and every decision below is testable on its own.
 */

/** A line that ends here finishes its thought; the next OCR line starts a new one. */
const ENDS = /[.!?…:;،؛؟。！？、」』„“"'»)]$/;
/** A trailing hyphen means the word continues on the next line. */
const BROKEN_WORD = /[-‐–]$/;
/** Characters an OCR engine returns from a box, a border or a scan artefact. */
const ARTEFACTS = /[|¦¬~^<>[\]{}«»]/g;
/** Control characters an OCR engine leaves from a bad glyph. */
const CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
/** A line of only digits, punctuation or HUD symbols carries no dialogue. */
const HUD_ONLY = /^[\d\s.,:%+\-/\\()*#§©¤°=]*$/;

/** Collapses the whitespace and artefacts an OCR pass leaves around one line. */
export function normalizeLine(value) {
  return String(value ?? '')
    .replace(CONTROLS, ' ')
    .replace(ARTEFACTS, ' ')
    .replace(/[ \t\u00a0\u1680\u2000-\u200a\u202f\u205f]+/g, ' ')
    .replace(/\s+([,.:;!?])/g, '$1')
    .trim();
}

/** True when a line carries nothing a translator could work with. */
export function isNoise(value) {
  const line = normalizeLine(value);
  if (line.length < 2) return true;
  if (HUD_ONLY.test(line)) return true;
  const letters = line.replace(/[^\p{L}\p{N}]/gu, '');
  if (!letters) return true;
  if (!/\p{L}/u.test(letters) && letters.length <= 5) return true;
  return false;
}

/** Splits an OCR result into raw lines, whatever it used as a line break. */
export function splitLines(text) {
  return String(text ?? '').split(/\r\n|[\n\r\u2028\u2029]/);
}

/**
 * Joins the lines one sentence was wrapped across. Only a broken word or a
 * lowercase continuation merges: two all-caps lines are two game lines, and
 * merging them would invent a sentence the game never showed.
 */
export function mergeWrapped(lines) {
  const out = [];
  for (const raw of lines) {
    const line = normalizeLine(raw);
    if (!line) continue;
    const last = out[out.length - 1];
    if (last && !ENDS.test(last)) {
      if (BROKEN_WORD.test(last)) {
        out[out.length - 1] = `${last.replace(BROKEN_WORD, '')}${line}`;
        continue;
      }
      const continues = /^[a-z\u0590-\u05ff\u0600-\u06ff]/.test(line);
      if (continues) {
        out[out.length - 1] = `${last} ${line}`;
        continue;
      }
    }
    out.push(line);
  }
  return out;
}

/** Normalised Levenshtein ratio: 1 for the same text, 0 for nothing in common. */
export function similarity(a, b) {
  const left = normalizeLine(a).toLowerCase();
  const right = normalizeLine(b).toLowerCase();
  if (!left || !right) return left === right ? 1 : 0;
  if (left === right) return 1;
  const cols = right.length + 1;
  let previous = Array.from({ length: cols }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j < cols; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return 1 - previous[cols - 1] / Math.max(left.length, right.length);
}

/** Drops the same line read twice with OCR jitter (one or two characters off). */
export function dedupe(lines, { threshold = 0.85 } = {}) {
  const out = [];
  for (const line of lines) {
    const last = out[out.length - 1];
    if (last && similarity(last, line) >= threshold) continue;
    out.push(line);
  }
  return out;
}

/** Groups lines into cues a subtitle box can show at once. */
export function toCues(lines, { maxChars = 84, maxLines = 2 } = {}) {
  const cues = [];
  for (const line of lines) {
    const last = cues[cues.length - 1];
    const fits = last && last.lines.length < maxLines && last.text.length + line.length + 1 <= maxChars;
    if (!fits) {
      cues.push({ id: cues.length + 1, lines: [line], text: line });
      continue;
    }
    last.lines.push(line);
    last.text = `${last.text} ${line}`;
  }
  return cues;
}

/**
 * One OCR result in, cues out: line breaks joined, noise counted, duplicates
 * dropped, then grouped. `dropped` is what the UI reports instead of hiding it.
 */
export function readFrame(text, options = {}) {
  const raw = splitLines(text);
  // Noise goes first, so a HUD number never merges into the line beside it.
  const kept = raw.filter((line) => !isNoise(line));
  const lines = dedupe(mergeWrapped(kept), options);
  return { lines, cues: toCues(lines, options), dropped: raw.length - kept.length, total: raw.length };
}
