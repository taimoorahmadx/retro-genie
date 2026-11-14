// Test helpers for the console package and its dependents. Importing this entry
// pulls in fast-check, so runtime code must never import it.
export {
  arbBytes,
  arbButtonLog,
  arbButtons,
  arbInt32,
  arbShade,
  arbU32,
} from "./arbitraries";
