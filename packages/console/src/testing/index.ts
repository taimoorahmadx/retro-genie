// Test helpers for the console package and its dependents. Importing this entry
// pulls in fast-check, so runtime code must never import it.
export {
  arbButtonLog,
  arbButtons,
  arbBytes,
  arbFramebuffer,
  arbInt32,
  arbLatchScript,
  arbPalette,
  arbShade,
  arbTileBank,
  arbTileBytes,
  arbTilePixels,
  arbU32,
  type LatchScriptEvent,
} from "./arbitraries";
