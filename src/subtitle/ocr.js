/**
 * OCR adapter: Tesseract.js (Apache-2.0) from its own CDN, run in this browser.
 *
 * Nothing is bundled and no model is committed: the engine WASM and the language
 * data are downloaded the first time a language is used, which is why the panel
 * says so and why a failure is reported as a failure rather than as empty text.
 * The address is pinned; `recognize` returns the raw text the pipeline reads.
 */

const CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js';

export const OCR_LANGS = [
  { id: 'eng', label: 'English' },
  { id: 'jpn', label: 'Japanese' },
  { id: 'kor', label: 'Korean' },
  { id: 'chi_sim', label: 'Chinese (simplified)' },
  { id: 'rus', label: 'Russian' },
  { id: 'ara', label: 'Arabic' },
  { id: 'fas', label: 'Persian' },
  { id: 'deu', label: 'German' },
  { id: 'fra', label: 'French' },
  { id: 'spa', label: 'Spanish' }
];

/**
 * Loads the engine for one language. Throws 'ocrLoad' when the module, the WASM
 * core or the language data cannot be fetched — the panel says exactly that.
 */
export async function createOcrEngine({ lang = 'eng', onProgress } = {}) {
  let module;
  try {
    module = await import(CDN);
  } catch (error) {
    throw new Error('ocrLoad');
  }

  const createWorker = module.createWorker ?? module.default?.createWorker;
  if (typeof createWorker !== 'function') throw new Error('ocrLoad');

  let worker;
  try {
    worker = await createWorker(lang, 1, {
      logger: (message) => {
        if (onProgress) onProgress(message);
      }
    });
  } catch (error) {
    throw new Error('ocrLoad');
  }

  return {
    lang,
    /** Raw text of one frame; throws 'ocrRun' when the engine fails on it. */
    async recognize(blob) {
      try {
        const result = await worker.recognize(blob);
        return String(result?.data?.text ?? '');
      } catch (error) {
        throw new Error('ocrRun');
      }
    },
    async terminate() {
      try {
        await worker.terminate();
      } catch (error) {
        /* already gone */
      }
    }
  };
}
