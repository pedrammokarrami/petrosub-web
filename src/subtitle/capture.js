/**
 * Frame capture: a shared screen or a screenshot you pick, downscaled for OCR.
 *
 * The OS decides whether a page may share a screen, so this adapter asks and then
 * reports the refusal instead of pretending a stream exists. Nothing here keeps a
 * frame: a frame is a Blob the caller hands to the OCR engine and drops.
 *
 * Inside the Android app the page cannot ask at all, so the app records the screen
 * itself and pushes every frame in (`window.PetrosubNative`). That is the one path
 * where a game open in another app on the same phone can be read.
 */

/** Screens are big; OCR reads a 1280 px wide frame just as well. */
const MAX_WIDTH = 1280;

/** The app's own screen recorder, when this page runs inside the Android app. */
export function nativeBridge(scope = globalThis) {
  const bridge = scope.PetrosubNative;
  if (!bridge || typeof bridge.startCapture !== 'function') return null;
  try {
    if (typeof bridge.captureSupported === 'function' && !bridge.captureSupported()) return null;
  } catch (error) {
    return null;
  }
  return bridge;
}

export function displaySupport(nav = globalThis.navigator) {
  if (nativeBridge()) return { ok: true, reason: null, native: true };
  if (typeof globalThis.isSecureContext === 'boolean' && !globalThis.isSecureContext) {
    return { ok: false, reason: 'secure' };
  }
  if (!nav?.mediaDevices?.getDisplayMedia) return { ok: false, reason: 'api' };
  return { ok: true, reason: null, native: false };
}

/** True when a picked file could be decoded, which every current browser can. */
export function imageSupport() {
  if (typeof globalThis.createImageBitmap === 'function') return { ok: true, reason: null };
  if (typeof globalThis.Image === 'function') return { ok: true, reason: null };
  return { ok: false, reason: 'image' };
}

function scaleFrame(source, width, height) {
  if (!width || !height) return null;
  const scale = Math.min(1, MAX_WIDTH / width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

/** Turns one frame the app sent as a data URL back into a Blob for the OCR pass. */
export async function frameBlob(dataUrl) {
  if (!dataUrl) return null;
  try {
    const response = await fetch(dataUrl);
    return await response.blob();
  } catch (error) {
    return null;
  }
}

/**
 * The Android app records the screen and calls back with each frame, so there is
 * no stream to tick: the frames arrive on their own. The app also reports its own
 * state (started, denied, stopped), because the page never sees the consent dialog.
 */
function startNativeCapture(bridge, { onFrame, onState } = {}) {
  let latest = '';
  let stopped = false;

  globalThis.__petrosubFrame = (dataUrl) => {
    if (stopped || typeof dataUrl !== 'string' || !dataUrl) return;
    latest = dataUrl;
    if (onFrame) onFrame(dataUrl);
  };
  globalThis.__petrosubCaptureState = (state) => {
    if (stopped || !onState) return;
    if (state === 'denied' || state === 'stopped') stopped = true;
    onState(state);
  };

  bridge.startCapture();

  return {
    native: true,
    stream: null,
    stop() {
      stopped = true;
      globalThis.__petrosubFrame = null;
      globalThis.__petrosubCaptureState = null;
      try {
        bridge.stopCapture();
      } catch (error) {
        /* the app is going away anyway */
      }
    },
    async grab() {
      return latest ? frameBlob(latest) : null;
    },
    size() {
      return { width: 0, height: 0 };
    }
  };
}

/**
 * Starts a share. `grab()` resolves a PNG of the current frame, or null before
 * the first frame arrives; `stop()` ends the share and the OS stops prompting.
 * Inside the Android app the frames arrive through `onFrame` instead.
 */
export async function startScreenCapture(options = {}) {
  const bridge = nativeBridge();
  if (bridge) return startNativeCapture(bridge, options);

  const support = displaySupport();
  if (!support.ok) throw new Error(support.reason);

  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30 },
    audio: false
  });
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch (error) {
    /* the first grab waits for a frame anyway */
  }

  return {
    stream,
    stop() {
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    },
    async grab() {
      const canvas = scaleFrame(video, video.videoWidth, video.videoHeight);
      return canvas ? toBlob(canvas) : null;
    },
    size() {
      return { width: video.videoWidth, height: video.videoHeight };
    }
  };
}

/** Downscales a screenshot the user picked, so one frame costs the OCR pass less. */
export async function readImage(file) {
  const support = imageSupport();
  if (!support.ok) throw new Error(support.reason);
  if (!file) throw new Error('file');

  const url = URL.createObjectURL(file);
  try {
    if (typeof globalThis.createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file);
      const canvas = scaleFrame(bitmap, bitmap.width, bitmap.height);
      if (bitmap.close) bitmap.close();
      if (!canvas) throw new Error('image');
      return toBlob(canvas);
    }
    const image = await new Promise((resolve, reject) => {
      const node = new Image();
      node.onload = () => resolve(node);
      node.onerror = () => reject(new Error('image'));
      node.src = url;
    });
    const canvas = scaleFrame(image, image.naturalWidth, image.naturalHeight);
    if (!canvas) throw new Error('image');
    return toBlob(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}
