/**
 * What this device is, for the one thing an iPhone needs that no browser
 * button can give: iOS installs the web app from Safari's Share sheet, not from
 * a button on the page. Nothing here reads a setting, so a test can describe a
 * device and check the answer without a browser.
 */

/** True on an iPhone, an iPad, or an iPadOS build that reports a Mac. */
export function isIOS(nav = globalThis.navigator) {
  const ua = String(nav?.userAgent || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13 reports a Mac; a touch screen gives it away.
  return /Macintosh/i.test(ua) && Number(nav?.maxTouchPoints) > 1;
}

/** True while the page runs from the home screen, without browser chrome. */
export function isStandalone(win = globalThis.window, nav = globalThis.navigator) {
  if (typeof nav?.standalone === 'boolean') return nav.standalone;
  return typeof win?.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)').matches;
}

/**
 * True when a web server sent the page. The iOS app loads the same page from its
 * own address (`petrosub://localhost`), and nothing can be installed from there.
 */
export function isWebPage(location = globalThis.location) {
  const protocol = String(location?.protocol || '');
  return protocol === 'http:' || protocol === 'https:';
}

/**
 * The line to show about installing the app, or null when there is nothing to do:
 * an iPhone or iPad that is not installed yet, served over http(s). The line goes
 * away once the app is installed, and it never claims an install path the browser
 * does not have: Android's menu installs by itself, and the iOS app is already
 * installed, from its own address (`petrosub://localhost`).
 */
export function installHint({ ios = isIOS(), standalone = isStandalone(), web = isWebPage() } = {}) {
  if (!web || !ios || standalone) return null;
  return 'installIosNote';
}
