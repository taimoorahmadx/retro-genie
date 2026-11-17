// Writes src/generated/json-schema.json from the Zod schemas. Spec: game-schema-and-template-system,
// task 4.7. Requirements 6.2, 6.5. The logic lives in src/json-schema-build.ts; this file is a thin
// wrapper. A failed export sets a non-zero exit code and leaves the file unchanged.
//
// Run from packages/schema: node --experimental-strip-types scripts/build-json-schema.ts
// Node's ESM loader does not add ".ts" to the extensionless imports that src uses, so a resolve
// hook is registered before any src module is imported. Hence the dynamic import.
import { register } from "node:module";
import { fileURLToPath } from "node:url";

const extensionlessTs = `
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (!specifier.startsWith(".")) throw error;
    for (const candidate of [specifier + ".ts", specifier + "/index.ts"]) {
      try {
        return await nextResolve(candidate, context);
      } catch {}
    }
    throw error;
  }
}`;
register(`data:text/javascript,${encodeURIComponent(extensionlessTs)}`, import.meta.url);

const { writeJsonSchemaFile } = await import("../src/json-schema-build");
const target = fileURLToPath(new URL("../src/generated/json-schema.json", import.meta.url));

try {
  writeJsonSchemaFile(target);
  console.log(`wrote ${target}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
