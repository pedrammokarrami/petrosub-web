/**
 * The live screen and the display window.
 *
 * This is the whole game-subtitles surface: one picture being read, one subtitle
 * line, one status and four controls. The work itself is in the modules beside
 * it — capture (./capture.js), OCR (./ocr.js), the pipeline (./pipeline.js), the
 * session phases (./session.js), the pairing channel (./relay.js) and the honest
 * capability rows (./capabilities.js) — so this file is the wiring and the paint.
 */
import { setLang, t } from '../i18n.js';
import { targetDir } from '../flow.js';
import { createPipeline } from './pipeline.js';
import { describeCapabilities } from './capabilities.js';
import {
  displaySupport,
  frameBlob,
  imageSupport,
  nativeBridge,
  readImage,
  startScreenCapture
} from './capture.js';
import {
  createCode,
  channelName,
  isValidCode,
  mirrorMessage,
  normalizeCode,
  acceptsMirror
} from './relay.js';
import { createOcrEngine, OCR_LANGS } from './ocr.js';
import { createSession, reduceSession, sessionSummary } from './session.js';

const CODE_KEY = 'petrosub.sub';
const FRAME_MS = 2000;
const HISTORY_MAX = 12;
const DISPLAY_MAX = 3;
/** The source is called stopped only after this much silence with lines shown. */
const SOURCE_MS = 30000;
const IDLE_MS = 6000;

const ENGINE_KEY = { libre: 'trViaLibre', lingva: 'trViaLingva', memory: 'trViaMemory' };
/** What the session phase is shown as, in the six states the product has. */
const STATUS = {
  idle: 'ready',
  capturing: 'listening',
  reading: 'listening',
  translating: 'translating',
  showing: 'listening',
  paused: 'paused',
  error: 'error'
};

const $ = (id) => document.getElementById(id);
const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function loadCode() {
  try {
    const saved = normalizeCode(localStorage.getItem(CODE_KEY) || '');
    if (isValidCode(saved)) return saved;
  } catch (error) {
    /* blocked storage: a code is made for this visit only */
  }
  return createCode();
}

function rememberCode(code) {
  try {
    localStorage.setItem(CODE_KEY, code);
  } catch (error) {
    /* blocked storage: the code stays for this visit */
  }
}

function openBus(code) {
  if (typeof BroadcastChannel !== 'function') return null;
  const name = channelName(code);
  if (!name) return null;
  try {
    return new BroadcastChannel(name);
  } catch (error) {
    return null;
  }
}

function engineNote(item) {
  if (item.status === 'error') return t('subLineFail');
  if (item.status !== 'done') return '';
  return ENGINE_KEY[item.engine] ? t(ENGINE_KEY[item.engine]) : item.engine;
}

/**
 * The live screen. Returns the handle the page keeps: `stop()` frees the stream,
 * the engine and the channel, so leaving it leaves nothing running.
 *
 * `settings()` is read on every frame, so a change in the sheet applies at once
 * without reloading the page.
 */
export function mountLive({ settings, translate, speak, sheet, onSettings, onExit }) {
  const ui = {
    code: loadCode(),
    capture: null,
    timer: null,
    paused: false,
    erased: false,
    busy: false,
    pending: '',
    picked: null,
    engine: null,
    pipeline: createPipeline({
      read: async (blob) => {
        if (!ui.engine) throw new Error('ocrLoad');
        return ui.engine.recognize(blob);
      },
      translate: (text) => translate(text)
    }),
    items: [],
    seq: 0,
    session: createSession(),
    idleTimer: null,
    size: 'm'
  };
  rememberCode(ui.code);
  const bus = openBus(ui.code);

  const el = {
    live: $('live'),
    status: $('live-status'),
    meta: $('live-meta'),
    settings: $('live-settings'),
    exit: $('live-exit'),
    frame: $('live-frame'),
    video: $('live-video'),
    placeholder: $('live-placeholder'),
    title: $('live-title'),
    hint: $('live-hint'),
    share: $('live-share'),
    shot: $('live-shot'),
    type: $('live-type'),
    file: $('live-file'),
    prev: $('live-prev'),
    source: $('live-source'),
    line: $('live-line'),
    meter: $('live-meter'),
    controls: $('live-controls'),
    pause: $('live-pause'),
    history: $('live-history'),
    display: $('live-display')
  };

  /** One phase of the little session machine, so the status is never made up. */
  function move(event) {
    ui.session = reduceSession(ui.session, event);
    paintStatus();
  }

  function paintStatus() {
    const phase = ui.session.phase;
    const state = ui.paused ? 'paused' : STATUS[phase] || 'ready';
    el.status.dataset.state = state;
    el.status.textContent = t(`status${state.charAt(0).toUpperCase()}${state.slice(1)}`);
    el.share.textContent = t(ui.capture ? 'subStop' : 'subShare');
    el.pause.textContent = t(ui.paused ? 'liveResume' : 'livePause');
    el.pause.disabled = !ui.capture;
  }

  function paintMeta() {
    const current = settings();
    const target = current.target || 'fa';
    el.meta.textContent = [current.platform, current.game, current.targetLabel].filter(Boolean).join(' · ');
    el.line.dataset.size = current.size || 'm';
    el.line.dir = targetDir(target);
    el.line.lang = target;
    el.prev.dir = targetDir(target);
    el.source.lang = current.ocr || 'eng';
  }

  function paintNotice(text, error = false) {
    el.meter.textContent = text;
    el.meter.classList.toggle('error', error);
  }

  function showPicture(stream) {
    el.video.srcObject = stream;
    el.video.hidden = false;
    el.frame.dataset.picture = 'true';
    el.placeholder.hidden = true;
    el.hint.hidden = true;
  }

  /** A screenshot you picked is the picture being read: it is drawn, not faked. */
  function showPicked(blob) {
    if (ui.picked) URL.revokeObjectURL(ui.picked);
    ui.picked = URL.createObjectURL(blob);
    el.frame.style.backgroundImage = `url("${ui.picked}")`;
    el.frame.dataset.picture = 'true';
    el.video.hidden = true;
    el.placeholder.hidden = true;
    el.hint.hidden = true;
  }

  /** A frame the Android app recorded: it is the picture being read, drawn as it is. */
  function showFramed(url) {
    if (ui.picked) {
      URL.revokeObjectURL(ui.picked);
      ui.picked = null;
    }
    el.frame.style.backgroundImage = `url("${url}")`;
    el.frame.dataset.picture = 'true';
    el.video.hidden = true;
    el.placeholder.hidden = true;
    el.hint.hidden = true;
  }

  function clearPicture() {
    el.video.srcObject = null;
    el.video.hidden = true;
    el.frame.dataset.picture = 'false';
    el.placeholder.hidden = false;
    el.hint.hidden = false;
    el.frame.style.backgroundImage = '';
    if (ui.picked) {
      URL.revokeObjectURL(ui.picked);
      ui.picked = null;
    }
  }

  /** One line, its original and the line before it, replaced as they arrive. */
  function paintLines(items) {
    const last = items[items.length - 1];
    const before = items[items.length - 2];
    el.line.hidden = !last;
    el.source.hidden = !last;
    el.prev.hidden = !before;
    if (last) {
      el.line.textContent = last.target || '—';
      el.line.dataset.fresh = 'true';
      el.source.textContent = last.source;
      el.source.dir = 'auto';
    }
    el.prev.textContent = before ? before.target : '';
    if (!items.length) paintNotice(t('liveEmpty'));
    paintOverlay(items);
  }

  /**
   * On Android the same line is drawn over the game by the app's own overlay window,
   * so the player can stay in Remote Play and still read it. Nothing is drawn when
   * the line has nowhere to go, and an app build without the overlay is simply quiet.
   */
  function paintOverlay(items) {
    const bridge = nativeBridge();
    if (!bridge || typeof bridge.showSubtitle !== 'function') return;
    const last = items[items.length - 1];
    try {
      if (!last || !last.target) {
        if (typeof bridge.hideSubtitle === 'function') bridge.hideSubtitle();
        return;
      }
      bridge.showSubtitle(last.target, targetDir(settings().target || 'fa'));
    } catch (error) {
      /* the bridge is gone, or this build has no overlay */
    }
  }

  function publish(items) {
    if (!bus) return;
    for (const item of items) {
      try {
        bus.postMessage(
          mirrorMessage({
            code: ui.code,
            seq: item.id,
            source: item.source,
            target: item.target,
            lang: settings().target || 'fa',
            engine: item.engine,
            at: item.at
          })
        );
      } catch (error) {
        /* the channel was closed */
      }
    }
  }

  async function ensureEngine(lang) {
    const wanted = lang || settings().ocr || 'eng';
    if (ui.engine && ui.engine.lang === wanted) return ui.engine;
    if (ui.engine) {
      const previous = ui.engine;
      ui.engine = null;
      await previous.terminate();
    }
    paintNotice(t('subOcrLoading'));
    ui.engine = await createOcrEngine({ lang: wanted });
    paintNotice('');
    return ui.engine;
  }

  async function readFrame(blob) {
    try {
      await ensureEngine();
    } catch (error) {
      move({ type: 'fail', code: 'ocrLoad' });
      paintNotice(t('subOcrFail'), true);
      return null;
    }
    move({ type: 'frame' });
    const result = await ui.pipeline.runFrame(blob);
    if (result.status === 'ok') {
      ui.items = ui.pipeline.getItems().slice(-HISTORY_MAX);
      paintLines(ui.items);
      move({ type: 'cues', count: result.added.length, dropped: result.dropped });
      move({ type: 'shown', count: result.added.length });
      paintNotice(t('subRead', { n: result.added.length, ms: result.added[0]?.ms ?? result.ms }));
      publish(result.added);
      if (!ui.paused) move({ type: 'frame' });
      const failed = result.added.find((item) => item.status === 'error');
      if (failed) paintNotice(t('subLineFail'), true);
      speakLast(result.added);
    } else if (result.status === 'seen') {
      paintNotice(t('subSame'));
    } else if (result.status === 'empty') {
      paintNotice(t('subNoText'));
    } else if (result.status === 'error') {
      move({ type: 'fail', code: 'ocrRun' });
      paintNotice(t('subOcrFail'), true);
    }
    return result;
  }

  /** The voice is read for the latest line only, and never before the subtitle. */
  function speakLast(items) {
    const current = settings();
    const last = items[items.length - 1];
    if (!last || last.status !== 'done' || current.voice === 'off' || !last.target) return;
    Promise.resolve()
      .then(() => speak(last.target))
      .catch((error) =>
        paintNotice(
          t(error?.message === 'trNoVoice' || error?.message === 'trNoSpeech' ? error.message : 'ttsFail'),
          true
        )
      );
  }

  function stopReading(reason = null) {
    clearTimeout(ui.timer);
    ui.timer = null;
    if (ui.capture) {
      ui.capture.stop();
      ui.capture = null;
    }
    clearPicture();
    paintOverlay([]);
    if (reason) paintNotice(t(reason), true);
    paintStatus();
  }

  /** One frame the app recorded: it is drawn, and read as soon as the last read ends. */
  function receivedFrame(url) {
    if (!ui.capture || ui.erased) return;
    showFramed(url);
    ui.pending = url;
    if (ui.paused || ui.busy) return;
    drainFrame();
  }

  async function drainFrame() {
    if (ui.busy || !ui.pending || ui.erased) return;
    const url = ui.pending;
    ui.pending = '';
    ui.busy = true;
    try {
      const blob = await frameBlob(url);
      if (blob && ui.capture && !ui.paused && !ui.erased) await readFrame(blob);
    } finally {
      ui.busy = false;
    }
    if (ui.pending && ui.capture && !ui.paused && !ui.erased) drainFrame();
  }

  /** The app's own recorder started, was refused, or was stopped by the system. */
  function captureState(state) {
    if (!ui.capture || ui.erased) return;
    if (state === 'denied') {
      ui.capture.stop();
      ui.capture = null;
      move({ type: 'fail', code: 'denied' });
      clearPicture();
      paintNotice(t('subDeny'), true);
      paintStatus();
      return;
    }
    if (state === 'stopped') {
      ui.capture.stop();
      ui.capture = null;
      move({ type: 'stop' });
      clearPicture();
      paintNotice(t('subIdle'));
      paintStatus();
    }
  }

  async function startReading() {
    const support = displaySupport();
    if (!support.ok) {
      paintNotice(t(support.reason === 'secure' ? 'subSecure' : 'subDeny'), true);
      return;
    }
    move({ type: 'begin' });
    paintNotice('');
    let capture;
    try {
      capture = await startScreenCapture({
        onFrame: receivedFrame,
        onState: captureState
      });
    } catch (error) {
      move({ type: 'fail', code: error.message });
      paintNotice(t(error.message === 'secure' ? 'subSecure' : 'subDeny'), true);
      return;
    }
    ui.capture = capture;
    ui.paused = false;
    ui.busy = false;
    ui.pending = '';

    if (capture.native) {
      // The app records the screen and sends each frame itself: there is no stream
      // to tick, and the game can be open in another app while it does.
      move({ type: 'frame' });
      paintNotice(t('subNativeNote'));
      paintStatus();
      return;
    }

    showPicture(capture.stream);
    move({ type: 'frame' });
    paintNotice(t('subIdle'));

    let ended = false;
    capture.stream.getVideoTracks().forEach((track) => {
      track.addEventListener('ended', () => {
        if (ended) return;
        ended = true;
        stopReading('subDeny');
        move({ type: 'fail', code: 'ended' });
      });
    });

    const tick = async () => {
      if (!ui.capture || ui.erased) return;
      if (ui.paused) return;
      const blob = await ui.capture.grab().catch(() => null);
      if (blob) await readFrame(blob);
      if (ui.capture && !ui.paused && !ui.erased) ui.timer = setTimeout(tick, FRAME_MS);
    };
    ui.timer = setTimeout(tick, 400);
  }

  function pause() {
    ui.paused = true;
    clearTimeout(ui.timer);
    ui.timer = null;
    paintStatus();
    paintNotice(t('statusPaused'));
  }

  function resume() {
    if (!ui.capture) return;
    ui.paused = false;
    move({ type: 'resume' });
    paintNotice('');
    if (ui.capture.native) {
      // The app keeps sending frames while paused; the newest one is read now.
      if (ui.pending) drainFrame();
      return;
    }
    const tick = async () => {
      if (!ui.capture || ui.paused || ui.erased) return;
      const blob = await ui.capture.grab().catch(() => null);
      if (blob) await readFrame(blob);
      if (ui.capture && !ui.paused && !ui.erased) ui.timer = setTimeout(tick, FRAME_MS);
    };
    ui.timer = setTimeout(tick, 0);
  }

  function openHistory() {
    const rows = ui.items
      .slice()
      .reverse()
      .map(
        (item) => `<div class="hist">
          <p class="hist__src" dir="auto">${esc(item.source)}</p>
          <p class="hist__line" lang="${esc(settings().target || 'fa')}" dir="auto">${esc(item.target || '—')}</p>
          <p class="hist__note">${esc(engineNote(item))}</p>
        </div>`
      )
      .join('');
    sheet.open({
      title: t('historyTitle'),
      html: `<div id="hist">${rows || `<p class="empty">${esc(t('historyEmpty'))}</p>`}</div>
        <div class="set">
          <button type="button" id="hist-clear" class="btn ghost">${esc(t('historyClear'))}</button>
        </div>`,
      after: (root) => {
        root.querySelector('#hist-clear')?.addEventListener('click', () => {
          ui.items = [];
          ui.pipeline.reset();
          sheet.close();
          paintLines([]);
        });
      }
    });
  }

  function openDisplay() {
    const env = {
      displayMedia: displaySupport().ok,
      image: imageSupport().ok,
      ocr: Boolean(ui.engine),
      translate: typeof navigator === 'undefined' ? false : navigator.onLine !== false,
      dom: true,
      broadcast: typeof BroadcastChannel === 'function',
      tts: false
    };
    const rows = describeCapabilities(env)
      .map(
        (row) => `<li>
          <span class="cap-state" data-state="${esc(row.status)}">${esc(
            t(
              { ready: 'subCapsReady', 'needs-setup': 'subCapsSetup', unsupported: 'subCapsUnsupported' }[
                row.status
              ]
            )
          )}</span>
          <span>${esc(t(row.key || row.label))}</span>
        </li>`
      )
      .join('');
    sheet.open({
      title: t('displayTitle'),
      html: `
        <div class="set">
          <span>${esc(t('displayCode'))}</span>
          <p class="code" id="sheet-code">${esc(ui.code)}</p>
          <p class="note">${esc(t('displayNote'))}</p>
          <p class="code code--sm" id="sheet-address" dir="ltr">${esc(
            `${location.pathname}?sub=${ui.code}&ui=${settings().uiLang || 'en'}`
          )}</p>
          ${settings().subtitle === 'tv' ? `<p class="note" id="sheet-mirror">${esc(t('displayMirrorNote'))}</p>` : ''}
          <button type="button" id="sheet-display-open" class="btn primary">${esc(t('displayOpen'))}</button>
          <p class="note" id="sheet-display-note" role="status"></p>
        </div>
        <div class="set">
          <span>${esc(t('capsTitle'))}</span>
          <ul class="caps">${rows}</ul>
        </div>`,
      after: (root) => {
        root.querySelector('#sheet-display-open')?.addEventListener('click', () => {
          const note = root.querySelector('#sheet-display-note');
          try {
            const url = `${location.pathname}?sub=${encodeURIComponent(ui.code)}&ui=${encodeURIComponent(
              settings().uiLang || 'en'
            )}`;
            if (!window.open(url, 'petrosub-display')) {
              note.textContent = t('subDisplayBlocked');
              note.classList.add('error');
              return;
            }
            note.textContent = t('displayNote');
          } catch (error) {
            note.textContent = t('subDisplayBlocked');
            note.classList.add('error');
          }
        });
      }
    });
  }

  /** The chrome fades while the game is being played and comes back on a touch or a key. */
  function wake() {
    el.live.dataset.idle = 'false';
    clearTimeout(ui.idleTimer);
    ui.idleTimer = setTimeout(() => {
      const inside = el.controls.contains(document.activeElement);
      if (!inside && !sheet.isOpen()) el.live.dataset.idle = 'true';
    }, IDLE_MS);
  }

  /**
   * One line typed by hand: the same translation chain as a line read from the
   * picture, so a person with no capture at all still gets a line, a voice and a
   * line on the display window.
   */
  function openTyped() {
    sheet.open({
      title: t('liveTypeTitle'),
      html: `<div class="set">
          <textarea id="type-input" rows="3" dir="auto" placeholder="${esc(t('trPh'))}"></textarea>
          <div class="row">
            <button type="button" id="type-run" class="btn primary">${esc(t('trRun'))}</button>
            <button type="button" id="type-speak" class="btn ghost" hidden>${esc(t('trSpeak'))}</button>
          </div>
          <p class="note" id="type-note" role="status"></p>
          <p class="live__line" id="type-line" dir="auto" hidden></p>
          <p class="note" id="type-via" hidden></p>
        </div>`,
      after: (root) => {
        const input = root.querySelector('#type-input');
        const note = root.querySelector('#type-note');
        const line = root.querySelector('#type-line');
        const via = root.querySelector('#type-via');
        const run = root.querySelector('#type-run');
        const say = (text, error = false) => {
          note.textContent = text;
          note.classList.toggle('error', error);
        };
        let result = '';
        const send = async () => {
          const text = input.value.trim();
          if (!text) return say(t('trEmpty'));
          if (new TextEncoder().encode(text).length > 500) return say(t('trTooLong'));
          say(t('trBusy'));
          run.disabled = true;
          const target = settings().target || 'fa';
          try {
            const answer = await translate(text);
            result = answer.text;
            line.hidden = false;
            line.textContent = result;
            line.dir = targetDir(target);
            line.lang = target;
            via.hidden = false;
            via.textContent = ENGINE_KEY[answer.engine] ? t(ENGINE_KEY[answer.engine]) : '';
            root.querySelector('#type-speak').hidden = settings().voice === 'off';
            say('');
            ui.seq += 1;
            const item = {
              id: ui.seq,
              source: text,
              target: result,
              engine: answer.engine,
              status: 'done',
              at: Date.now(),
              ms: 0
            };
            ui.items = ui.items.concat(item).slice(-HISTORY_MAX);
            paintLines(ui.items);
            paintNotice('');
            publish([item]);
          } catch (error) {
            say(
              t(
                error.message === 'quota' ? 'trQuota' : error.message === 'blocked' ? 'trBlocked' : 'trFail'
              ),
              true
            );
          } finally {
            run.disabled = false;
          }
        };
        run.addEventListener('click', send);
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            send();
          }
        });
        root.querySelector('#type-speak').addEventListener('click', async () => {
          try {
            await speak(result);
          } catch (error) {
            say(
              t(
                error?.message === 'trNoVoice' || error?.message === 'trNoSpeech'
                  ? error.message
                  : 'ttsFail'
              ),
              true
            );
          }
        });
        input.focus();
      }
    });
  }

  function stop() {
    ui.erased = true;
    clearTimeout(ui.timer);
    clearTimeout(ui.idleTimer);
    ui.timer = null;
    if (ui.capture) {
      ui.capture.stop();
      ui.capture = null;
    }
    if (ui.engine) {
      const engine = ui.engine;
      ui.engine = null;
      engine.terminate();
    }
    if (bus) {
      try {
        bus.close();
      } catch (error) {
        /* already closed */
      }
    }
    clearPicture();
    paintOverlay([]);
    el.live.dataset.idle = 'false';
    el.line.hidden = true;
    el.source.hidden = true;
    el.prev.hidden = true;
    paintNotice('');
    onExit();
  }

  el.share.addEventListener('click', () => {
    if (ui.capture) {
      stopReading();
      move({ type: 'stop' });
      return;
    }
    startReading();
  });

  el.shot.addEventListener('click', () => el.file.click());
  el.type.addEventListener('click', openTyped);
  el.file.addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    let blob;
    try {
      blob = await readImage(file);
    } catch (error) {
      paintNotice(t('subImageFail'), true);
      return;
    }
    // A picked frame needs no stream: the picture being read is the one chosen,
    // drawn from its own file, never a stand-in image.
    showPicked(blob);
    await readFrame(blob);
  });

  el.pause.addEventListener('click', () => (ui.paused ? resume() : pause()));
  el.history.addEventListener('click', openHistory);
  el.display.addEventListener('click', openDisplay);
  el.settings.addEventListener('click', () => onSettings());
  // A phone has no Escape: the back arrow leaves the live screen, one tap.
  el.exit.addEventListener('click', stop);

  document.addEventListener('pointermove', wake, { passive: true });
  document.addEventListener('keydown', wake);
  el.controls.addEventListener('focusin', wake);

  window.addEventListener('offline', () => {
    clearTimeout(ui.timer);
    ui.timer = null;
    paintNotice(t('trFail'), true);
    el.status.dataset.state = 'offline';
    el.status.textContent = t('statusOffline');
  });
  window.addEventListener('online', () => {
    paintStatus();
    if (ui.capture && !ui.paused) resume();
  });

  const support = displaySupport();
  el.title.textContent = t('liveNoPicture');
  el.hint.textContent = t('liveIdleHint');
  paintMeta();
  paintLines([]);
  if (!support.ok) {
    el.status.dataset.state = 'unsupported';
    el.status.textContent = t('statusUnsupported');
    el.share.disabled = true;
    paintNotice(t(support.reason === 'secure' ? 'subSecure' : 'connNoScreen'), true);
  } else {
    move({ type: 'begin' });
    move({ type: 'stop' });
  }
  wake();

  return {
    stop,
    status: () => sessionSummary(ui.session).phase,
    items: () => ui.items.slice(),
    code: () => ui.code,
    hasEngine: () => Boolean(ui.engine),
    refresh: () => {
      paintMeta();
      paintStatus();
    }
  };
}

/**
 * The display window: `?sub=CODE` shows the mirrored lines and nothing else.
 * It returns true when this page is a display, so the setup is not drawn under it.
 */
export function mountDisplay() {
  const params = new URLSearchParams(window.location.search);
  const code = normalizeCode(params.get('sub') || '');
  if (!isValidCode(code)) return false;
  const lang = params.get('lang') || 'fa';
  // The display is the same product in the same language as the screen it mirrors.
  setLang(params.get('ui') || 'en');

  document.title = `petrosub · ${code}`;
  const main = document.createElement('main');
  main.className = 'display';
  main.innerHTML = `
    <div class="display__top">
      <span>petrosub</span>
      <span id="display-code">${esc(code)}</span>
      <a class="display__back" id="display-back" href="./index.html">${esc(t('back'))}</a>
    </div>
    <ol class="display__lines sub-lines" id="display-lines" aria-live="polite"></ol>
    <p class="display__note note" id="display-note">${esc(t('subWaiting'))}</p>`;
  document.body.innerHTML = '';
  document.body.append(main);

  const list = $('display-lines');
  const note = $('display-note');
  const name = channelName(code);

  if (!name || typeof BroadcastChannel !== 'function') {
    note.textContent = t('subNoChannel');
    return true;
  }

  let bus;
  try {
    bus = new BroadcastChannel(name);
  } catch (error) {
    note.textContent = t('subNoChannel');
    return true;
  }

  let quiet = null;
  const armQuiet = () => {
    clearTimeout(quiet);
    if (!list.children.length) return;
    quiet = setTimeout(() => {
      note.hidden = false;
      note.textContent = t('liveSourceStopped');
    }, SOURCE_MS);
  };

  bus.onmessage = (event) => {
    if (!acceptsMirror(event.data, code)) return;
    const item = event.data;
    note.hidden = true;
    list.insertAdjacentHTML(
      'afterbegin',
      `<li class="display__item sub-item">
        <p class="sub-src" dir="auto">${esc(item.source)}</p>
        <p class="sub-line" lang="${esc(item.lang || lang)}" dir="auto">${esc(item.target)}</p>
      </li>`
    );
    while (list.children.length > DISPLAY_MAX) list.lastElementChild.remove();
    armQuiet();
  };

  return true;
}

/** Every language the OCR engine can read, for a settings row. */
export const TEXT_LANGUAGES = OCR_LANGS;
