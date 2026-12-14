/**
 * The subtitle pipeline: one captured frame becomes translated subtitle lines.
 *
 * The OCR reader and the translator are injected, so the order of the steps, the
 * de-duplication of a still frame, a failed line and the measured latency are all
 * testable without a browser, a model or a network.
 */
import { readFrame } from './text.js';

export function createPipeline({
  read,
  translate,
  now = () => Date.now(),
  maxItems = 8,
  seenLimit = 40
} = {}) {
  const items = [];
  const seen = [];
  let busy = false;
  let seq = 0;

  function remember(text) {
    seen.push(text.toLowerCase());
    while (seen.length > seenLimit) seen.shift();
  }

  /**
   * Reads one frame, translates what is new in it and keeps the newest items.
   * `status` is 'ok' (new lines), 'seen' (a still frame), 'empty' (no text),
   * 'error' (OCR failed) or 'busy' (a frame is already being read).
   */
  async function runFrame(input) {
    if (busy) return { status: 'busy', added: [], cues: [], lines: [], ms: 0 };
    busy = true;
    const started = now();
    try {
      let raw;
      try {
        raw = String((await read(input)) ?? '');
      } catch (error) {
        return { status: 'error', added: [], cues: [], lines: [], error: 'ocr', ms: now() - started };
      }

      const frame = readFrame(raw);
      if (!frame.cues.length) {
        return { status: 'empty', added: [], cues: [], lines: [], dropped: frame.dropped, ms: now() - started };
      }

      const added = [];
      for (const cue of frame.cues) {
        const key = cue.text.toLowerCase();
        if (seen.includes(key)) continue;
        remember(cue.text);
        seq += 1;
        const item = {
          id: seq,
          source: cue.text,
          target: '',
          engine: '',
          status: 'pending',
          error: null,
          at: now(),
          ms: 0
        };
        try {
          const translated = await translate(cue.text);
          item.target = String(translated?.text ?? '');
          item.engine = String(translated?.engine ?? '');
          item.status = item.target ? 'done' : 'empty';
        } catch (error) {
          item.status = 'error';
          item.error = String(error?.message || 'translate');
        }
        item.ms = now() - started;
        added.push(item);
      }

      if (!added.length) {
        return { status: 'seen', added, cues: frame.cues, lines: frame.lines, dropped: frame.dropped, ms: now() - started };
      }

      items.push(...added);
      while (items.length > maxItems) items.shift();
      return {
        status: 'ok',
        added,
        cues: frame.cues,
        lines: frame.lines,
        dropped: frame.dropped,
        ms: now() - started
      };
    } finally {
      busy = false;
    }
  }

  return {
    runFrame,
    getItems: () => items.slice(),
    isBusy: () => busy,
    reset: () => {
      items.length = 0;
      seen.length = 0;
      seq = 0;
    }
  };
}
