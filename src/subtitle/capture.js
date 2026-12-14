/**
 * Frame capture: a shared screen or a screenshot you pick, downscaled for OCR.
 *
 * The OS decides whether a page may share a screen, so this adapter asks and then
 * reports the refusal instead of pretending a stream exists. Nothing here keeps a
 * frame: a frame is a Blob the caller hands to the OCR engine and drops.
 */

/** Screens are big; OCR reads a 1280 px wide frame just as well. */
const MAX_WIDTH = 1280;

export function displaySupport(nav = globalThis.navigator) {
  if (typeof globalThis.isSecureContext === 'boolean' && !globalThis.isSecureContext) {
    return { ok: false, reason: 'secure' };
  }
  if (!nav?.mediaDevices?.getDisplayMedia) return { ok: false, reason: 'api' };
  return { ok: true, reason: null };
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

/**
 * Starts a share. `grab()` resolves a PNG of the current frame, or null before
 * the first frame arrives; `stop()` ends the share and the OS stops prompting.
 */
export async function startScreenCapture() {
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
