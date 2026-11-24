// Browser-only helpers: turn a picked file or a live video frame into a small JPEG data URL for
// the avatar route, or extract a raw PixelBuffer for instant local photoToSprite dithering.
// The logic worth testing lives in camera-ops.ts.
import type { PixelBuffer } from "@retrogenie/camera";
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

export function pixelBufferFromVideo(video: HTMLVideoElement): PixelBuffer {
  const width = video.videoWidth;
  const height = video.videoHeight;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d canvas");
  ctx.drawImage(video, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  return { width, height, data: imgData.data };
}

export async function pixelBufferFromFile(file: File): Promise<PixelBuffer> {
  let imgBitmap: ImageBitmap | HTMLImageElement;
  let width: number;
  let height: number;
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    width = bitmap.width;
    height = bitmap.height;
    imgBitmap = bitmap;
  } else {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    URL.revokeObjectURL(url);
    width = img.naturalWidth;
    height = img.naturalHeight;
    imgBitmap = img;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d canvas");
  ctx.drawImage(imgBitmap, 0, 0);
  if ("close" in imgBitmap && typeof (imgBitmap as ImageBitmap).close === "function") {
    (imgBitmap as ImageBitmap).close();
  }
  const imgData = ctx.getImageData(0, 0, width, height);
  return { width, height, data: imgData.data };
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
