// Hostile values: odd data of every shape the parser and validator must survive. Some are JSON,
// some are not (undefined, functions, symbols, bigints, sparse arrays, own __proto__ keys).
// Spec: game-schema-and-template-system, task 4.3. Requirements 14.1, 14.3.
import fc from "fast-check";

const sparseArray = fc.integer({ min: 2, max: 6 }).map((n) => {
  const values = new Array<unknown>(n);
  values[n - 1] = 1;
  return values;
});

const nullPrototype = fc.string().map((key) => {
  const value = Object.create(null) as Record<string, unknown>;
  value[key] = 1;
  return value;
});

// JSON.parse makes "__proto__" an own data property, which object literals cannot.
const ownProtoKey: fc.Arbitrary<unknown> = fc.constant(
  JSON.parse('{"__proto__": {"polluted": true}}') as unknown,
);

export const arbHostile: fc.Arbitrary<unknown> = fc.oneof(
  fc.constant(undefined),
  fc.constant(() => 0),
  fc.string().map((text) => Symbol(text)),
  fc.bigInt(),
  sparseArray,
  nullPrototype,
  ownProtoKey,
  fc.constant(null),
  fc.boolean(),
  fc.double(),
  fc.string(),
  fc.array(fc.jsonValue()),
  fc.dictionary(fc.string(), fc.jsonValue()),
);
