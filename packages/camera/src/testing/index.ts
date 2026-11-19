// Test helpers for the camera package and for the Bayer half of the spec-vs-vibe experiment.
// Importing this entry pulls in fast-check, so runtime code must never import it.
export { checkNeverThrows, checkPhotoContract, type PhotoFn } from "./photo-contract";
export {
  arbHostileOptions,
  arbHostilePixels,
  arbPixelInput,
  type PixelInput,
} from "./pixel-buffer-arb";
