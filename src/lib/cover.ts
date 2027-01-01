const MAX_SIDE = 960;

function waitFor(target: HTMLVideoElement, event: string, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error(`timeout: ${event}`)), ms);
    const ok = () => done();
    const fail = () => done(new Error('video error'));
    function done(error?: Error) {
      clearTimeout(timer);
      target.removeEventListener(event, ok);
      target.removeEventListener('error', fail);
      if (error) reject(error);
      else resolve();
    }
    target.addEventListener(event, ok, { once: true });
    target.addEventListener('error', fail, { once: true });
  });
}

function toJpeg(source: CanvasImageSource, width: number, height: number, maxSide = MAX_SIDE): Promise<Blob | null> {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return Promise.resolve(null);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84));
}

/** Take a still from the video. Returns null when this browser cannot decode it. */
export async function coverFromVideo(file: Blob, at?: number): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  // iOS only decodes frames for a video that is part of the page.
  video.style.cssText = 'position:fixed;top:0;inset-inline-start:0;width:2px;height:2px;opacity:0;pointer-events:none;';
  document.body.appendChild(video);
  try {
    const ready = waitFor(video, 'loadeddata', 12_000);
    video.src = url;
    video.load();
    await ready;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    // The very first frame is often black, so look a little further in.
    const target = at ?? Math.min(1, duration * 0.2);
    if (target > 0) {
      const seeked = waitFor(video, 'seeked', 6_000);
      video.currentTime = target;
      await seeked.catch(() => undefined);
    }
    // Give the decoder a moment to paint the frame that was just reached.
    await new Promise((resolve) => setTimeout(resolve, 120));
    if (!video.videoWidth) return null;
    return await toJpeg(video, video.videoWidth, video.videoHeight);
  } catch {
    return null;
  } finally {
    video.removeAttribute('src');
    video.load();
    video.remove();
    URL.revokeObjectURL(url);
  }
}

/** Shrink a picked photo so product images and logos do not fill the phone. */
export async function shrinkImage(file: Blob, maxSide = 1400): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const blob = await toJpeg(image, image.naturalWidth, image.naturalHeight, maxSide);
    return blob && (blob.size < file.size || !/^image\/(jpeg|png|webp)$/.test(file.type)) ? blob : file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}
