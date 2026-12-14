/**
 * What this build can and cannot do, in one place.
 *
 * The live screen shows these rows in its display sheet instead of claiming a
 * feature the platform does not give a web app, and each row carries the key the
 * interface language translates. `env` is injected, so a test can describe a
 * device (or no device at all) and check that nothing turns ready without proof.
 *
 * status is 'ready' (works now), 'needs-setup' (works once something is loaded
 * or installed) or 'unsupported' (no web API can do it, on any device).
 */

const ROWS = [
  {
    id: 'screen',
    key: 'capScreen',
    label: 'Screen capture (share this screen)',
    ready: 'The platform hands the page a screen stream, once you pick it.',
    setup: null,
    unsupported: 'This browser has no screen capture; read a screenshot instead.',
    flag: 'displayMedia'
  },
  {
    id: 'image',
    key: 'capImage',
    label: 'OCR of a screenshot you pick',
    ready: 'A file you pick is read on this device.',
    setup: null,
    unsupported: 'This browser cannot decode a picture.',
    flag: 'image'
  },
  {
    id: 'ocr',
    key: 'capOcr',
    label: 'OCR engine (Tesseract, WASM)',
    ready: 'Loaded in this browser; the language data is cached after the first use.',
    setup: 'Downloads about 5 MB of engine and 4–15 MB per language on first use.',
    unsupported: 'The engine needs WebAssembly and a worker; this browser has none.',
    flag: 'ocr'
  },
  {
    id: 'translate',
    key: 'capTranslate',
    label: 'Translation (LibreTranslate, Lingva)',
    ready: 'Open-source servers answer, or your own LibreTranslate address.',
    setup: null,
    unsupported: 'The device is offline; the translation services cannot be reached.',
    flag: 'translate'
  },
  {
    id: 'subtitles',
    key: 'capSubtitles',
    label: 'Subtitles on this screen',
    ready: 'Rendered here, at the size you chose.',
    setup: null,
    unsupported: 'This page cannot render text.',
    flag: 'dom'
  },
  {
    id: 'display',
    key: 'capDisplay',
    label: 'A second display window on this device',
    ready: 'A second window shows the same lines over a local channel.',
    setup: 'This browser has no BroadcastChannel; open the same page in a tab instead.',
    unsupported: null,
    flag: 'broadcast'
  },
  {
    id: 'relay',
    key: 'capRelay',
    label: 'Subtitles on another device (TV, monitor)',
    ready: null,
    setup: 'Needs the Android TV client built from this repository, then a paired session.',
    unsupported: 'A browser page can only reach windows of its own browser.',
    flag: 'crossDevice'
  },
  {
    id: 'overlay',
    key: 'capOverlay',
    label: 'Overlay drawn over another app',
    ready: null,
    setup: null,
    unsupported: 'No browser can draw over another app; that needs the Android app.',
    flag: 'overlay'
  },
  {
    id: 'gameAudio',
    key: 'capGameAudio',
    label: 'Game audio capture',
    ready: null,
    setup: null,
    unsupported: 'No web API gives one page the audio of another app.',
    flag: 'gameAudio'
  },
  {
    id: 'tvClient',
    key: 'capTvClient',
    label: 'Android TV client',
    ready: null,
    setup: 'The TV build is an APK from this repository; install it on the TV, then pair.',
    unsupported: null,
    flag: 'tv'
  },
  {
    id: 'tts',
    key: 'capTts',
    label: 'Spoken translation',
    ready: 'An open-source voice server, or a voice installed on this device.',
    setup: 'No voice for the target was found on this device; set a Piper address.',
    unsupported: null,
    flag: 'tts'
  },
  {
    id: 'psn',
    key: 'capPsn',
    label: 'PSN sign-in (Remote Play, a second account)',
    ready: null,
    setup: null,
    unsupported: 'Sony gives a page no sign-in, and Remote Play pairing is the console’s own protocol.',
    flag: 'psn'
  }
];

const STATUS = {
  ready: 'ready',
  setup: 'needs-setup',
  unsupported: 'unsupported'
};

/**
 * Rows with the status this device actually reaches.
 *
 * `displayMedia`     the page has navigator.mediaDevices.getDisplayMedia
 * `image`            the page can open a file input and decode an image
 * `ocr`              tesseract.js and WASM are available (engine already loaded)
 * `translate`        the network is reachable
 * `dom`              the page can render text
 * `broadcast`        BroadcastChannel exists
 * `crossDevice`      a paired native display client is connected (never from a page)
 * `overlay`          the platform lets a page draw over another app (never)
 * `gameAudio`        the platform lets a page capture another app's audio (never)
 * `tv`               the Android TV client is installed and paired
 * `tts`              speechSynthesis has a voice for the target, or a voice server is set
 */
export function describeCapabilities(env = {}) {
  return ROWS.map((row) => {
    if (row.flag === 'ocr' && env.ocr) {
      return { id: row.id, key: row.key, label: row.label, status: STATUS.ready, detail: row.ready };
    }
    if (row.flag === 'crossDevice' || row.flag === 'overlay' || row.flag === 'gameAudio') {
      return { id: row.id, key: row.key, label: row.label, status: STATUS.unsupported, detail: row.unsupported };
    }
    if (row.flag === 'tv' || row.flag === 'tts') {
      const ready = Boolean(env[row.flag]);
      return {
        id: row.id,
        key: row.key,
        label: row.label,
        status: ready ? STATUS.ready : STATUS.setup,
        detail: ready ? row.ready : row.setup || row.unsupported
      };
    }
    if (env[row.flag]) {
      return { id: row.id, key: row.key, label: row.label, status: STATUS.ready, detail: row.ready };
    }
    const detail = row.setup || row.unsupported;
    return {
      id: row.id,
      key: row.key,
      label: row.label,
      status: row.setup ? STATUS.setup : STATUS.unsupported,
      detail
    };
  });
}

/** True when at least one capture path exists, so the panel can say what to press. */
export function hasCapturePath(env = {}) {
  return describeCapabilities(env).some(
    (row) => (row.id === 'screen' || row.id === 'image') && row.status !== STATUS.unsupported
  );
}
