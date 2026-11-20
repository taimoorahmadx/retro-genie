// Browser-only helpers: turn a picked file or a live video frame into a small JPEG data URL for
// the avatar route. Everything is shrunk to CAPTURE_MAX_SIDE first, so a 12 MP phone photo never
// becomes a 48 MB pixel array and the upload stays near 50 KB. The logic worth testing lives in
// camera-ops.ts.
import { CAPTURE_MAX_SIDE, fitWithin } from "./camera-ops";

const JPEG_QUALITY = 0.8;

function dataUrlFrom(source: CanvasImageSource, sourceWidth: number, sourceHeight: number): string {
  const { width, height } = fitWithin(sourceWidth, sourceHeight, CAPTURE_MAX_SIDE);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d canvas");
  // JPEG has no transparency, so a see-through PNG would turn black without this.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
}

// Decodes with the camera's rotation applied (EXIF), so an upright phone photo is upright here.
// Browsers without the orientation option on createImageBitmap fall back to an <img>, which
// applies EXIF rotation by default.
export async function dataUrlFromFile(file: File): Promise<string> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      try {
        return dataUrlFrom(bitmap, bitmap.width, bitmap.height);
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
    return dataUrlFrom(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function dataUrlFromVideo(video: HTMLVideoElement): string {
  return dataUrlFrom(video, video.videoWidth, video.videoHeight);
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
