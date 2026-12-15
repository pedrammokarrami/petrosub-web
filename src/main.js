/**
 * petrosub: one question at a time, then the live translator.
 *
 * The first run is one continuous page: language, platform, connection, target
 * language, subtitle, voice, and then "You're ready" — never a dashboard, never
 * two questions at once. This file holds the page, the sheet and the services it
 * calls; what each answer allows lives in ./flow.js, and the live screen and its
 * display window live in ./subtitle/panel.js.
 */
import { GAMES } from './data.js';
import { startField } from './particles.js';
import { ICONS } from './icons.js';
import { setLang, t, applyTranslations, langDir } from './i18n.js';
import { installHint } from './device.js';
import {
  QUESTIONS,
  PLATFORMS,
  TARGETS,
  normalizeSetup,
  applyChoice,
  options as stageOptions,
  valueOf,
  nextStage,
  previousStage,
  firstMissing,
  isReady,
  answered,
  summary,
  migrateLegacy
} from './flow.js';
import { displaySupport, imageSupport } from './subtitle/capture.js';
import { describeCapabilities } from './subtitle/capabilities.js';
import { mountLive, mountDisplay, TEXT_LANGUAGES } from './subtitle/panel.js';
import { createAmbient } from './sound.js';

const KEY = 'petrosub.v3';
const LEGACY_KEY = 'petrosub.v2';
const SIZES = ['s', 'm', 'l'];
const SIZE_KEY = { s: 'sizeS', m: 'sizeM', l: 'sizeL' };
const ASK = {
  language: 'askLanguage',
  platform: 'askPlatform',
  connection: 'askConnection',
  target: 'askTarget',
  subtitle: 'askSubtitle',
  voice: 'askVoice'
};
const HINT = {
  language: 'hintLanguage',
  platform: 'hintPlatform',
  connection: 'hintConnection',
  target: 'hintTarget',
  subtitle: 'hintSubtitle',
  voice: 'hintVoice'
};
const OCR_KEY = {
  eng: 'ocrEng',
  jpn: 'ocrJpn',
  kor: 'ocrKor',
  chi_sim: 'ocrChi',
  rus: 'ocrRus',
  ara: 'ocrAra',
  fas: 'ocrFas',
  deu: 'ocrDeu',
  fra: 'ocrFra',
  spa: 'ocrSpa'
};
/** The language the OCR engine read, as a translation source. */
const OCR_ISO = { eng: 'en', jpn: 'ja', kor: 'ko', chi_sim: 'zh', rus: 'ru', ara: 'ar', fas: 'fa', deu: 'de', fra: 'fr', spa: 'es' };
const ENGINE_KEY = { libre: 'trViaLibre', lingva: 'trViaLingva', memory: 'trViaMemory' };

const PREF_DEFAULTS = {
  ocr: 'eng',
  size: 'm',
  game: '',
  trServer: '',
  ttsServer: '',
  volume: 0.5,
  sound: false
};

const $ = (id) => document.getElementById(id);
const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

/**
 * What this device really gives, read again at every decision so a phone that
 * goes offline or a browser without screen capture is told the truth at once.
 */
function env() {
  return {
    displayMedia: displaySupport().ok,
    images: imageSupport().ok,
    broadcast: typeof BroadcastChannel === 'function',
    speech: hasVoice() || Boolean(state.prefs.ttsServer),
    online: navigator.onLine !== false
  };
}

function hasVoice() {
  if (!('speechSynthesis' in window)) return false;
  const target = state.setup.target || 'fa';
  return speechSynthesis
    .getVoices()
    .some((voice) => voice.lang && voice.lang.toLowerCase().startsWith(target));
}

/** Reads what the previous build stored, so nobody answers the same question twice. */
function readStored() {
  let fresh = null;
  try {
    fresh = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch (error) {
    fresh = null;
  }
  if (fresh && typeof fresh === 'object') {
    return {
      setup: normalizeSetup(fresh.setup || {}, env()),
      prefs: {
        ...PREF_DEFAULTS,
        ...(fresh.prefs || {}),
        ocr: pick(fresh.prefs?.ocr, TEXT_LANGUAGES.map((l) => l.id), PREF_DEFAULTS.ocr),
        size: pick(fresh.prefs?.size, SIZES, PREF_DEFAULTS.size)
      }
    };
  }
  let old = null;
  try {
    old = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
  } catch (error) {
    old = null;
  }
  if (!old || typeof old !== 'object') return null;
  return {
    setup: migrateLegacy(old, env()) || normalizeSetup({}, env()),
    prefs: {
      ocr: 'eng',
      size: pick(old.aaSize, SIZES, PREF_DEFAULTS.size),
      game: GAMES.some((game) => game.id === old.game) ? old.game : '',
      trServer: String(old.trServer || ''),
      ttsServer: String(old.ttsServer || ''),
      volume: PREF_DEFAULTS.volume,
      sound: false
    }
  };
}

// The live setup starts from the defaults, then takes what was stored, so every
// function below can read it while the page is being built.
const state = {
  setup: normalizeSetup(
    { target: 'fa' },
    { displayMedia: true, images: true, broadcast: true, speech: false, online: true }
  ),
  prefs: { ...PREF_DEFAULTS }
};
const stored = readStored();
if (stored) {
  state.setup = stored.setup;
  state.prefs = stored.prefs;
}

const ui = {
  stage: 'language',
  query: '',
  run: 0,
  ending: false,
  focus: null
};
const ambient = createAmbient();
let live = null;

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ setup: state.setup, prefs: state.prefs }));
  } catch (error) {
    /* blocked storage: this visit keeps its own setup */
  }
}

/* ---------- the sheet: one surface for settings, history and the code ---------- */

const sheet = {
  open({ title, html, after }) {
    $('sheet-title').textContent = title;
    $('sheet-body').innerHTML = html;
    ui.focus = document.activeElement;
    $('sheet').hidden = false;
    document.body.classList.add('sheet-open');
    $('sheet-close').focus();
    if (after) after($('sheet-body'));
  },
  close() {
    if ($('sheet').hidden) return;
    $('sheet').hidden = true;
    document.body.classList.remove('sheet-open');
    if (ui.focus && ui.focus.focus) ui.focus.focus();
    ui.focus = null;
  },
  isOpen: () => !$('sheet').hidden
};

/* ---------- the page ---------- */

function filteredOptions(stage) {
  const query = ui.query.trim().toLowerCase();
  const rows = stageOptions(stage, state.setup, env());
  if (!query) return rows;
  return rows.filter((option) => (option.name || t(option.key)).toLowerCase().includes(query));
}

function optionHtml(stage, option, value) {
  const label = option.name || t(option.key);
  const note = option.noteKey ? t(option.noteKey) : '';
  const tag =
    option.status === 'works'
      ? ''
      : `<span class="tag">${esc(t(option.status === 'setup' ? 'stateSetup' : 'stateUnavailable'))}</span>`;
  return `<button type="button" class="option" role="radio" aria-checked="${option.id === value ? 'true' : 'false'}" data-choice="${stage}:${esc(option.id)}" data-status="${esc(option.status)}"${option.selectable ? '' : ' aria-disabled="true" disabled'}>
    <span class="label">
      <span class="name">${esc(label)}</span>
      ${note ? `<span class="note">${esc(note)}</span>` : ''}
    </span>
    ${tag}
  </button>`;
}

/**
 * A PlayStation gets a guide, because only a PlayStation has the second account:
 * Remote Play takes the controller when the main account signs in, and a second
 * account watches the picture instead. The guide is words a person follows, not a
 * sign-in this page cannot do.
 */
function guideButton() {
  const platform = PLATFORMS.find((option) => option.id === state.setup.platform);
  if (platform?.family !== 'console') return '';
  if (platform.id !== 'ps5' && platform.id !== 'ps4') return '';
  return ` <button type="button" id="stage-guide" class="guide-open" data-sheet-keep>${esc(
    t('guideOpen')
  )}</button>`;
}

/** The second-account steps, in the order Sony's own app takes them. */
function guideHtml() {
  const steps = [1, 2, 3, 4]
    .map((n) => `<li><span class="guide-n">${n}</span><p>${esc(t(`guideStep${n}`))}</p></li>`)
    .join('');
  return `<p class="note">${esc(t('guideLead'))}</p>
    <ol class="guide">${steps}</ol>
    <p class="note">${esc(t('guideSafe'))}</p>`;
}

function optionsHtml(stage) {
  const rows = filteredOptions(stage);
  const value = valueOf(stage, state.setup);
  if (!rows.length) return '';
  if (stage !== 'connection') {
    return `<div class="options" role="radiogroup" aria-labelledby="stage-title">${rows
      .map((option) => optionHtml(stage, option, value))
      .join('')}</div>`;
  }
  const works = rows.filter((option) => option.selectable);
  const rest = rows.filter((option) => !option.selectable);
  const list = (group) =>
    `<div class="options" role="radiogroup" aria-labelledby="stage-title">${group
      .map((option) => optionHtml(stage, option, value))
      .join('')}</div>`;
  return `${works.length ? `<p class="group-head">${esc(t('groupWorks'))}</p>${list(works)}` : ''}
    ${
      rest.length
        ? `<p class="group-head">${esc(t('groupUnavailable'))}${guideButton()}</p>${list(rest)}`
        : ''
    }`;
}

function stageHtml(stage) {
  if (stage === 'ready') return readyHtml();
  const index = QUESTIONS.indexOf(stage) + 1;
  const search =
    stage === 'language' || stage === 'target'
      ? `<input id="stage-search" class="search" type="search" autocomplete="off" spellcheck="false" value="${esc(ui.query)}" placeholder="${esc(t('searchPh'))}" aria-label="${esc(t('searchPh'))}" />`
      : '';
  const hint =
    stage === 'language' ? `${t('hintLanguage')} ${t('languageNote')}` : t(HINT[stage]);
  const back =
    stage === 'language'
      ? ''
      : `<button type="button" id="stage-back" class="btn ghost">${esc(t('back'))}</button>`;
  const ahead = valueOf(stage, state.setup)
    ? `<button type="button" id="stage-continue" class="btn primary">${esc(t('continue'))}</button>`
    : '';
  const empty = filteredOptions(stage).length ? 'hidden' : '';
  return `<div class="stage__main">
      <div class="stage__ask">
        <p class="eyebrow">${esc(t('stepOf', { n: index, total: QUESTIONS.length }))}</p>
        <h1 class="question" id="stage-title">${esc(t(ASK[stage]))}</h1>
        <p class="hint" id="stage-hint">${esc(hint)}</p>
      </div>
      <div class="stage__body">
        ${search}
        <div id="stage-options">${optionsHtml(stage)}</div>
        <p class="empty" id="stage-empty" ${empty}>${esc(t('searchEmpty'))}</p>
      </div>
    </div>
    <div class="stage__foot">${back}${ahead}</div>`;
}

function readyHtml() {
  const rows = summary(state.setup, env());
  const row = (label, option) =>
    option
      ? `<div><dt>${esc(t(label))}</dt><dd>${esc(option.name || t(option.key))}${
          option.noteKey ? `<small>${esc(t(option.noteKey))}</small>` : ''
        }</dd></div>`
      : '';
  const game = GAMES.find((item) => item.id === state.prefs.game);
  // An iPhone has no install button: Safari's Share sheet is the only way in.
  const install = installHint();
  return `<div class="stage__main">
      <div class="stage__ask">
        <p class="eyebrow">${esc(t('eyebrowReady'))}</p>
        <h1 class="question" id="stage-title">${esc(t('readyTitle'))}</h1>
        <p class="hint" id="stage-hint">${esc(t('readyHint'))}</p>
      </div>
      <dl class="summary" id="stage-summary">
        ${row('summaryPlatform', rows.platform)}
        ${row('summaryConnection', rows.connection)}
        ${row('summaryTarget', rows.target)}
        ${row('summarySubtitle', rows.subtitle)}
        ${row('summaryVoice', rows.voice)}
        ${game ? `<div><dt>${esc(t('setGame'))}</dt><dd>${esc(game.title)}</dd></div>` : ''}
      </dl>
      ${install ? `<p class="install" id="install-note">${esc(t(install))}</p>` : ''}
    </div>
    <div class="stage__foot">
      <button type="button" id="stage-edit" class="btn ghost">${esc(t('editSetup'))}</button>
      <button type="button" id="stage-start" class="btn primary">${esc(t('startTranslating'))}</button>
    </div>`;
}

function paintRail() {
  const done = answered(state.setup, env());
  const current = QUESTIONS.indexOf(ui.stage);
  $('stage-rail').innerHTML = QUESTIONS.map(
    (stage, index) =>
      `<li data-done="${index < done || ui.stage === 'ready'}" data-current="${
        ui.stage !== 'ready' && index === current
      }"></li>`
  ).join('');
}

function paintSound() {
  const on = state.prefs.sound;
  $('sound').setAttribute('aria-pressed', on ? 'true' : 'false');
  $('sound').setAttribute('aria-label', t(on ? 'soundOn' : 'soundOff'));
  $('sound').querySelector('.icon').innerHTML = ICONS[on ? 'sound' : 'mute'];
}

function applyLogos(root = document) {
  root.querySelectorAll('[data-logo]').forEach((node) => {
    node.innerHTML = ICONS[node.dataset.logo] || '';
  });
}

function paint() {
  const root = $('stage');
  setLang(state.setup.lang);
  root.dataset.anim = 'in';
  root.innerHTML = stageHtml(ui.stage);
  document.documentElement.lang = state.setup.lang;
  document.documentElement.dir = langDir(state.setup.lang);
  applyTranslations(document);
  paintRail();
  applyLogos();
  paintSound();
}

/** One stage leaves upward, the next arrives from below; reduced motion skips it. */
function go(stage) {
  if (stage !== 'ready' && !QUESTIONS.includes(stage)) return;
  if (stage === ui.stage && stage !== 'ready') {
    paint();
    return;
  }
  ui.stage = stage;
  ui.query = '';
  ui.run += 1;
  const run = ui.run;
  if (reduceMotion()) {
    paint();
    return;
  }
  $('stage').dataset.anim = 'out';
  setTimeout(() => {
    if (run === ui.run) paint();
  }, 150);
}

function choose(stage, id) {
  const option = stageOptions(stage, state.setup, env()).find((row) => row.id === id);
  if (!option || !option.selectable) return;
  state.setup = applyChoice(state.setup, stage, id, env());
  if (stage === 'language') setLang(state.setup.lang);
  persist();
  ui.query = '';
  // The choice is confirmed where it was made, then the next question arrives.
  $('stage-options').innerHTML = optionsHtml(stage);
  $('stage-empty').hidden = Boolean(filteredOptions(stage).length);
  if (stage === 'language') {
    document.documentElement.lang = state.setup.lang;
    document.documentElement.dir = langDir(state.setup.lang);
    applyTranslations(document);
    $('stage-title').textContent = t(ASK[stage]);
    $('stage-hint').textContent = `${t('hintLanguage')} ${t('languageNote')}`;
  }
  if (stage === 'target') {
    $('stage-search').placeholder = t('searchPh');
  }
  // The sound label follows the interface language, so it is painted last.
  paintSound();
  setTimeout(() => {
    if (ui.stage === stage) go(nextStage(stage));
  }, reduceMotion() ? 0 : 280);
}

function resumeStage() {
  if (!stored) return 'language';
  if (isReady(state.setup, env())) return 'ready';
  const missing = firstMissing(state.setup, env());
  return missing === 'language' ? 'platform' : missing;
}

/* ---------- live ---------- */

function startLive() {
  ambient.stop();
  $('app').hidden = true;
  $('live').hidden = false;
  document.body.classList.add('live-open');
  document.documentElement.lang = state.setup.lang;
  applyTranslations(document);
  applyLogos(document);
  live = mountLive({
    settings: () => ({
      ocr: state.prefs.ocr,
      size: state.prefs.size,
      voice: state.setup.voice,
      target: state.setup.target,
      subtitle: state.setup.subtitle,
      uiLang: state.setup.lang,
      targetLabel: TARGETS.find((item) => item.id === state.setup.target)?.name || '',
      platform: PLATFORMS.find((item) => item.id === state.setup.platform)?.short || '',
      game: GAMES.find((item) => item.id === state.prefs.game)?.title || ''
    }),
    translate: (text) => fetchTranslation(text),
    speak: (text) => speakTranslated(text),
    sheet,
    onSettings: () => openSettings(),
    onExit: () => endLive()
  });
}

function endLive() {
  if (ui.ending) return;
  ui.ending = true;
  const handle = live;
  live = null;
  if (handle) handle.stop();
  $('live').hidden = true;
  $('app').hidden = false;
  document.body.classList.remove('live-open');
  ui.ending = false;
  // The live screen was started from "You're ready.", so it goes back there.
  go('ready');
  if (state.prefs.sound) ambient.start(ambient.volume());
}

/* ---------- the sheet: settings ---------- */

function gameListHtml(query) {
  const text = query.trim().toLowerCase();
  const list = text ? GAMES.filter((game) => game.title.toLowerCase().includes(text)) : GAMES;
  if (!list.length) return `<p class="empty">${esc(t('gameEmpty'))}</p>`;
  const rows = list
    .slice(0, 40)
    .map(
      (game) =>
        `<button type="button" class="option" role="radio" aria-checked="${
          state.prefs.game === game.id
        }" data-game="${esc(game.id)}" data-status="works"><span class="label"><span class="name">${esc(
          game.title
        )}</span></span></button>`
    )
    .join('');
  return `<p class="note">${esc(t('gameCount', { n: list.length, total: GAMES.length }))}</p><div class="options">${rows}</div>`;
}

function settingsHtml() {
  const current = state.setup;
  const envNow = env();
  const voice = stageOptions('voice', current, envNow).filter((option) => option.selectable);
  const caps = describeCapabilities({
    displayMedia: envNow.displayMedia,
    image: envNow.images,
    ocr: Boolean(live && live.hasEngine()),
    translate: envNow.online,
    dom: true,
    broadcast: envNow.broadcast,
    tts: envNow.speech
  })
    .map(
      (row) =>
        `<li><span class="cap-state" data-state="${esc(row.status)}">${esc(
          t(
            { ready: 'subCapsReady', 'needs-setup': 'subCapsSetup', unsupported: 'subCapsUnsupported' }[row.status]
          )
        )}</span><span>${esc(t(row.key || row.label))}</span></li>`
    )
    .join('');
  return `<div class="set">
      <span>${esc(t('setTextLang'))}</span>
      <select data-set="ocr">${TEXT_LANGUAGES.map(
        (language) =>
          `<option value="${esc(language.id)}"${language.id === state.prefs.ocr ? ' selected' : ''}>${esc(
            t(OCR_KEY[language.id] || language.label)
          )}</option>`
      ).join('')}</select>
    </div>
    <div class="set">
      <span>${esc(t('setTarget'))}</span>
      <select data-set="target">${TARGETS.map(
        (target) =>
          `<option value="${esc(target.id)}"${target.id === current.target ? ' selected' : ''}>${esc(
            target.name
          )}</option>`
      ).join('')}</select>
    </div>
    <div class="set">
      <span>${esc(t('setSize'))}</span>
      <div class="seg">${SIZES.map(
        (size) =>
          `<button type="button" data-size="${size}" aria-pressed="${
            state.prefs.size === size ? 'true' : 'false'
          }">${esc(t(SIZE_KEY[size]))}</button>`
      ).join('')}</div>
    </div>
    <div class="set">
      <span>${esc(t('setVoice'))}</span>
      <select data-set="voice">${voice.map(
        (option) => `<option value="${esc(option.id)}"${option.id === current.voice ? ' selected' : ''}>${esc(
          option.name || t(option.key)
        )}</option>`
      ).join('')}</select>
    </div>
    <div class="set">
      <span>${esc(t('setServer'))}</span>
      <input type="url" inputmode="url" autocomplete="off" spellcheck="false" dir="ltr" data-set="trServer" value="${esc(
        state.prefs.trServer
      )}" placeholder="https://libretranslate.example.com" />
      <p class="note">${esc(t('trServerNote'))}</p>
    </div>
    <div class="set">
      <span>${esc(t('setVoiceServer'))}</span>
      <input type="url" inputmode="url" autocomplete="off" spellcheck="false" dir="ltr" data-set="ttsServer" value="${esc(
        state.prefs.ttsServer
      )}" placeholder="http://192.168.1.20:5002/api/tts" />
      <p class="note">${esc(t('ttsServerNote'))}</p>
    </div>
    <div class="set">
      <span>${esc(t('setGame'))}</span>
      <input type="search" autocomplete="off" data-set="gameQuery" placeholder="${esc(t('gameSearchPh'))}" aria-label="${esc(t('gameSearch'))}" />
      <div id="set-games">${gameListHtml('')}</div>
    </div>
    <div class="set">
      <span>${esc(t('setSound'))}</span>
      <div class="seg">
        <button type="button" data-sound="off" aria-pressed="${state.prefs.sound ? 'false' : 'true'}">${esc(t('soundOff'))}</button>
        <button type="button" data-sound="on" aria-pressed="${state.prefs.sound ? 'true' : 'false'}">${esc(t('soundOn'))}</button>
      </div>
      <label class="set"><span>${esc(t('volume'))}</span>
        <input type="range" data-set="volume" min="0" max="1" step="0.05" value="${esc(state.prefs.volume)}" />
      </label>
    </div>
    <div class="set">
      <span>${esc(t('setWorks'))}</span>
      <ul class="caps">${caps}</ul>
    </div>
    <div class="set">
      <button type="button" class="btn ghost" id="set-clear" data-sheet-keep>${esc(t('setClear'))}</button>
      <p class="note" id="set-note" role="status"></p>
    </div>`;
}

function openGuide() {
  sheet.open({ title: t('guideTitle'), html: guideHtml() });
}

function openSettings() {
  // The live module holds the capability rows (it knows the loaded engine).
  sheet.open({
    title: t('settingsTitle'),
    html: settingsHtml(),
    after: (root) => {
      const note = root.querySelector('#set-note');
      const say = (text, error = false) => {
        note.textContent = text;
        note.classList.toggle('error', error);
      };
      root.querySelector('#set-clear')?.addEventListener('click', () => {
        try {
          localStorage.removeItem(KEY);
          localStorage.removeItem(LEGACY_KEY);
        } catch (error) {
          /* blocked storage: nothing was stored */
        }
        state.setup = normalizeSetup({ target: 'fa' }, env());
        state.prefs = { ...PREF_DEFAULTS };
        setLang(state.setup.lang);
        ambient.stop();
        if (live) live.stop();
        sheet.close();
        go('language');
        say(t('setCleared'));
      });
      root.querySelector('[data-set="volume"]')?.addEventListener('input', (event) => {
        state.prefs.volume = Number(event.target.value) || 0;
        persist();
        ambient.setVolume(state.prefs.volume);
      });
    }
  });
}

/* ---------- translation and voice ---------- */

const LINGVA = ['https://lingva.ml', 'https://lingva.lunar.icu'];
const LIBRE = ['https://libretranslate.de', 'https://translate.argosopentech.com', 'https://libretranslate.com'];

const cleanServer = (value) => String(value || '').trim().replace(/\/+$/, '');
const libreUrl = (endpoint) => (endpoint.endsWith('/translate') ? endpoint : `${endpoint}/translate`);

/**
 * LibreTranslate: open-source translation over HTTP. A public server may need a
 * key or refuse a cross-origin call, and then the note says so; a server on your
 * own network removes both limits.
 */
async function requestLibre(endpoint, text, source, target) {
  const response = await fetch(libreUrl(endpoint), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: text, source, target, format: 'text' })
  });
  if (response.status === 429) throw new Error('quota');
  if (response.status === 400 || response.status === 403) throw new Error('blocked');
  if (!response.ok) throw new Error('service');
  const data = await response.json();
  const translated = data.translatedText || data.translation;
  if (!translated) throw new Error('service');
  return translated;
}

/** Lingva: an open-source frontend with a JSON API. */
async function requestLingva(endpoint, text, source, target) {
  const response = await fetch(`${endpoint}/api/v1/${source}/${target}/${encodeURIComponent(text)}`);
  if (!response.ok) throw new Error('service');
  const data = await response.json();
  if (!data.translation) throw new Error('service');
  return data.translation;
}

/** A free public API, used last and always labelled as not open source. */
async function requestMemory(text, source, target) {
  const response = await fetch(
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${source}%7C${target}`
  );
  if (!response.ok) throw new Error('service');
  const data = await response.json();
  const status = Number(data.responseStatus);
  if (status === 429) throw new Error('quota');
  if (status !== 200 || !data.responseData?.translatedText) throw new Error('service');
  const translated = String(data.responseData.translatedText);
  if (!translated || /INVALID|QUERY LENGTH/i.test(translated)) throw new Error('service');
  return translated;
}

/**
 * One line in, one line out: `{ text, engine }`, where the engine names the
 * service that answered so the screen labels it honestly. Your own server is
 * authoritative and never falls back to another service.
 */
async function fetchTranslation(text) {
  const source = OCR_ISO[state.prefs.ocr] || 'en';
  const target = state.setup.target || 'fa';
  const custom = cleanServer(state.prefs.trServer);
  if (custom) return { text: await requestLibre(custom, text, source, target), engine: 'libre' };

  const failures = [];
  for (const endpoint of LINGVA) {
    try {
      return { text: await requestLingva(endpoint, text, source, target), engine: 'lingva' };
    } catch (error) {
      failures.push(error.message);
    }
  }
  for (const endpoint of LIBRE) {
    try {
      return { text: await requestLibre(endpoint, text, source, target), engine: 'libre' };
    } catch (error) {
      failures.push(error.message);
    }
  }
  try {
    return { text: await requestMemory(text, source, target), engine: 'memory' };
  } catch (error) {
    failures.push(error.message);
  }
  if (failures.includes('quota')) throw new Error('quota');
  if (failures.includes('blocked')) throw new Error('blocked');
  throw new Error('service');
}

/** Plays audio from an open-source voice server (Piper or Coqui over HTTP). */
async function speakFromServer(text) {
  const endpoint = cleanServer(state.prefs.ttsServer);
  if (!endpoint) return false;
  const target = state.setup.target || 'fa';
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      language: target,
      language_id: target,
      speaker: `${target}_IR`,
      speaker_id: `${target}_IR`
    })
  });
  if (!response.ok) throw new Error('ttsFail');
  const type = response.headers.get('content-type') || '';
  if (!type.startsWith('audio/')) throw new Error('ttsFail');
  const url = URL.createObjectURL(await response.blob());
  const audio = new Audio(url);
  try {
    await new Promise((resolve, reject) => {
      audio.addEventListener('ended', resolve, { once: true });
      audio.addEventListener('error', () => reject(new Error('ttsFail')), { once: true });
      audio.play().catch(() => reject(new Error('ttsFail')));
    });
  } finally {
    URL.revokeObjectURL(url);
  }
  return true;
}

/**
 * Reads the line aloud: a voice server when its address is set, otherwise a
 * voice for the target language installed on this device. When neither exists it
 * says so instead of reading English as if it were Persian.
 */
async function speakTranslated(text) {
  if (!text) return;
  if (await speakFromServer(text)) return;
  if (!('speechSynthesis' in window)) throw new Error('trNoSpeech');
  const target = state.setup.target || 'fa';
  const voice = speechSynthesis.getVoices().find((item) => item.lang && item.lang.toLowerCase().startsWith(target));
  if (!voice) throw new Error('trNoVoice');
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}

/* ---------- events ---------- */

function bindStage() {
  const root = $('stage');

  root.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-choice]');
    if (choice) {
      const [stage, id] = choice.dataset.choice.split(':');
      choose(stage, id);
      return;
    }
    if (event.target.closest('#stage-back')) return go(previousStage(ui.stage));
    if (event.target.closest('#stage-continue')) return go(nextStage(ui.stage));
    if (event.target.closest('#stage-guide')) return openGuide();
    if (event.target.closest('#stage-edit')) return go('language');
    if (event.target.closest('#stage-start')) return startLive();
  });

  root.addEventListener('input', (event) => {
    if (event.target.id !== 'stage-search') return;
    ui.query = event.target.value;
    $('stage-options').innerHTML = optionsHtml(ui.stage);
    $('stage-empty').hidden = Boolean(filteredOptions(ui.stage).length);
  });
}

function bindEvents() {
  bindStage();

  $('sound').addEventListener('click', () => {
    state.prefs.sound = !state.prefs.sound;
    persist();
    paintSound();
    if (state.prefs.sound) ambient.start(state.prefs.volume);
    else ambient.stop();
  });

  $('sheet-close').addEventListener('click', () => sheet.close());
  $('sheet').addEventListener('click', (event) => {
    if (event.target === $('sheet')) sheet.close();
  });

  document.addEventListener('click', (event) => {
    if (!sheet.isOpen()) return;
    if ($('sheet').contains(event.target)) return;
    if (event.target.closest('[data-sheet-keep]')) return;
    sheet.close();
  });

  const body = $('sheet-body');

  body.addEventListener('change', (event) => {
    const field = event.target.dataset.set;
    if (field === 'ocr') {
      state.prefs.ocr = pick(event.target.value, TEXT_LANGUAGES.map((language) => language.id), 'eng');
      persist();
    } else if (field === 'target') {
      state.setup = applyChoice(state.setup, 'target', event.target.value, env());
      persist();
      if (live) live.refresh();
    } else if (field === 'voice') {
      state.setup = applyChoice(state.setup, 'voice', event.target.value, env());
      persist();
      if (live) live.refresh();
    }
  });

  body.addEventListener('input', (event) => {
    const field = event.target.dataset.set;
    if (field === 'trServer' || field === 'ttsServer') {
      state.prefs[field] = String(event.target.value || '').trim();
      persist();
    } else if (field === 'gameQuery') {
      body.querySelector('#set-games').innerHTML = gameListHtml(event.target.value);
    }
  });

  body.addEventListener('click', (event) => {
    const size = event.target.closest('[data-size]');
    if (size) {
      state.prefs.size = pick(size.dataset.size, SIZES, 'm');
      persist();
      body.querySelectorAll('[data-size]').forEach((button) => {
        button.setAttribute('aria-pressed', button.dataset.size === state.prefs.size ? 'true' : 'false');
      });
      if (live) live.refresh();
      return;
    }
    const sound = event.target.closest('[data-sound]');
    if (sound) {
      state.prefs.sound = sound.dataset.sound === 'on';
      persist();
      paintSound();
      if (state.prefs.sound) ambient.start(state.prefs.volume);
      else ambient.stop();
      body.querySelectorAll('[data-sound]').forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.sound === (state.prefs.sound ? 'on' : 'off')));
      });
      return;
    }
    const game = event.target.closest('[data-game]');
    if (game) {
      state.prefs.game = game.dataset.game;
      persist();
      game.parentElement.querySelectorAll('[data-game]').forEach((button) => {
        button.setAttribute('aria-checked', String(button.dataset.game === state.prefs.game));
      });
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (sheet.isOpen()) sheet.close();
    else if (live) live.stop();
  });

  window.addEventListener('online', () => {
    if (live) live.refresh();
    else paint();
  });
  window.addEventListener('offline', () => {
    if (live) live.refresh();
  });
}

/**
 * Android TV remote: the arrows move focus in reading order and the centre
 * button (Enter) activates, because a D-pad has no pointer. A typing field and a
 * select keep their own arrow behaviour.
 */
function bindTvRemote() {
  const typing = (el) =>
    el &&
    (el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      (el.tagName === 'INPUT' && el.type !== 'range'));

  document.addEventListener('keydown', (event) => {
    const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
    const backward = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
    if (!forward && !backward) return;
    if (!sheet.isOpen() && typing(document.activeElement)) return;

    const scope = sheet.isOpen() ? $('sheet') : live ? $('live') : $('app');
    const items = Array.from(
      scope.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]'
      )
    ).filter((el) => !el.closest('[hidden]') && el.getClientRects().length > 0);
    if (!items.length) return;

    event.preventDefault();
    const current = items.indexOf(document.activeElement);
    const step = forward ? 1 : -1;
    const next = current === -1 ? 0 : (current + step + items.length) % items.length;
    items[next].focus();
    items[next].scrollIntoView({ block: 'nearest' });
  });
}

/** Installs the offline shell when the app is served over http(s); optional. */
function registerShell() {
  if (!('serviceWorker' in navigator)) return;
  if (!window.location.protocol.startsWith('http')) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {
      /* the app runs without the offline shell */
    });
  });
}

/**
 * A phone keeps the copy of the page it opened, so a build published while that
 * copy sits in the background is noticed when it comes back: the version file is
 * asked for once more, and only a different version reloads the page. A phone that
 * is offline keeps the copy it has. Bump `version.json` with every change here.
 */
const VERSION_URL = 'version.json';
let build = null;

async function readBuild() {
  try {
    const response = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return null;
    const data = await response.json();
    return typeof data.build === 'string' ? data.build : null;
  } catch (error) {
    return null; // offline: this copy stays, and nothing is reloaded
  }
}

function watchBuild() {
  readBuild().then((value) => {
    build = value;
  });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !build) return;
    const fresh = await readBuild();
    if (fresh && fresh !== build) location.reload();
  });
}

function init() {
  // A display window (?sub=CODE) shows the mirrored lines and nothing else.
  if (mountDisplay()) return;

  startField($('field'), { reduceMotion: reduceMotion() });
  setLang(state.setup.lang);
  bindEvents();
  bindTvRemote();
  registerShell();
  watchBuild();
  go(resumeStage());
}

init();
