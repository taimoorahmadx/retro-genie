// Browser-only helpers: turn a picked file or a live video frame into a small PixelBuffer.
// Everything is shrunk to CAPTURE_MAX_SIDE before getImageData, so a 12 MP phone photo never
// becomes a 48 MB pixel array. The logic worth testing lives in camera-ops.ts.
import type { PixelBuffer } from "@retrogenie/camera";
import { CAPTURE_MAX_SIDE, fitWithin } from "./camera-ops";

function pixelsFrom(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  mirror: boolean,
): PixelBuffer {
  const { width, height } = fitWithin(sourceWidth, sourceHeight, CAPTURE_MAX_SIDE);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2d canvas");
  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  return { width, height, data: image.data };
}

// Decodes with the camera's rotation applied (EXIF), so an upright phone photo is upright here.
// Browsers without the orientation option on createImageBitmap fall back to an <img>, which
// applies EXIF rotation by default.
export async function pixelsFromFile(file: File): Promise<PixelBuffer> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      try {
        return pixelsFrom(bitmap, bitmap.width, bitmap.height, false);
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to the <img> path.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return pixelsFrom(img, img.naturalWidth, img.naturalHeight, false);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// The live preview is mirrored like a bathroom mirror, so the snapshot is mirrored too.
// What the player sees is what goes into the sprite.
export function pixelsFromVideo(video: HTMLVideoElement): PixelBuffer {
  return pixelsFrom(video, video.videoWidth, video.videoHeight, true);
}

export function liveCameraAvailable(): boolean {
  return (
    typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function"
  );
}

export function stopStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) track.stop();
}
