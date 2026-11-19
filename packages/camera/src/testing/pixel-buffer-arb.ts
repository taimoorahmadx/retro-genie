// Generators for the camera property tests. Importing this file pulls in fast-check, so
// runtime code must never import it. The Bayer half of the spec-vs-vibe experiment reuses it.
// Spec: camera-to-sprite, task 1.3. Property CS-P1.
import fc from "fast-check";
import type { PhotoCrop, PhotoOptions, PixelBuffer } from "../types";

export interface PixelInput {
  readonly pixels: PixelBuffer;
  readonly options: PhotoOptions | undefined;
}

// ---------------------------------------------------------------------------------------------
// Well-formed input
// ---------------------------------------------------------------------------------------------

// Sizes below 8 and below 16 come out often, so the "crop smaller than the sprite" path runs.
const arbDimension = fc.oneof(
  { weight: 6, arbitrary: fc.integer({ min: 1, max: 40 }) },
  { weight: 2, arbitrary: fc.constant(1) },
  { weight: 1, arbitrary: fc.integer({ min: 41, max: 120 }) },
);

const arbDims: fc.Arbitrary<readonly [number, number]> = fc.oneof(
  { weight: 8, arbitrary: fc.tuple(arbDimension, arbDimension) },
  { weight: 1, arbitrary: fc.tuple(fc.constant(1), fc.integer({ min: 1, max: 200 })) },
  { weight: 1, arbitrary: fc.tuple(fc.integer({ min: 1, max: 200 }), fc.constant(1)) },
);

const bytesOf = (length: number): fc.Arbitrary<Uint8Array> =>
  fc.uint8Array({ minLength: length, maxLength: length });

const repeatPixel = (rgba: readonly number[], pixelCount: number): Uint8Array => {
  const data = new Uint8Array(pixelCount * 4);
  for (let i = 0; i < pixelCount; i++) data.set(rgba, i * 4);
  return data;
};

// Opaque gray that grows from the left column to the right column.
const horizontalRamp = (width: number, height: number): Uint8Array => {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gray = Math.floor((x * 255) / Math.max(width - 1, 1));
      data.set([gray, gray, gray, 255], (y * width + x) * 4);
    }
  }
  return data;
};

const withAlpha = (bytes: Uint8Array, alpha: number): Uint8Array => {
  const data = Uint8Array.from(bytes);
  for (let i = 3; i < data.length; i += 4) data[i] = alpha;
  return data;
};

const arbRgba = fc.tuple(
  fc.integer({ min: 0, max: 255 }),
  fc.integer({ min: 0, max: 255 }),
  fc.integer({ min: 0, max: 255 }),
  fc.integer({ min: 0, max: 255 }),
);

const arbPixelBytes = (width: number, height: number): fc.Arbitrary<Uint8Array> => {
  const pixelCount = width * height;
  return fc.oneof(
    bytesOf(pixelCount * 4),
    fc.constant(repeatPixel([0, 0, 0, 0], pixelCount)),
    fc.constant(repeatPixel([255, 255, 255, 255], pixelCount)),
    bytesOf(pixelCount * 4).map((bytes) => withAlpha(bytes, 0)),
    bytesOf(pixelCount * 4).map((bytes) => withAlpha(bytes, 255)),
    arbRgba.map((rgba) => repeatPixel(rgba, pixelCount)),
    fc.constant(horizontalRamp(width, height)),
  );
};

const arbPixelData = (width: number, height: number): fc.Arbitrary<PixelBuffer["data"]> =>
  fc
    .tuple(arbPixelBytes(width, height), fc.boolean())
    .map(([bytes, clamped]) => (clamped ? Uint8ClampedArray.from(bytes) : bytes));

const arbCrop = (width: number, height: number): fc.Arbitrary<PhotoCrop> =>
  fc
    .integer({ min: 1, max: Math.min(width, height) })
    .chain((side) =>
      fc
        .tuple(
          fc.integer({ min: 0, max: width - side }),
          fc.integer({ min: 0, max: height - side }),
        )
        .map(([x, y]) => ({ x, y, side })),
    );

// Keys are absent, not undefined: PhotoOptions is checked with exactOptionalPropertyTypes.
const arbOptions = (width: number, height: number): fc.Arbitrary<PhotoOptions | undefined> =>
  fc.oneof(
    { weight: 1, arbitrary: fc.constant(undefined) },
    {
      weight: 9,
      arbitrary: fc.record(
        {
          size: fc.constantFrom(8 as const, 16 as const),
          visibleShadesOnly: fc.boolean(),
          crop: arbCrop(width, height),
        },
        { requiredKeys: [] },
      ),
    },
  );

// Any photo (1 x 1, single rows and columns, uniform, transparent, either typed array kind)
// together with any valid option combination whose crop fits the photo.
export const arbPixelInput: fc.Arbitrary<PixelInput> = arbDims.chain(([width, height]) =>
  fc
    .record({ data: arbPixelData(width, height), options: arbOptions(width, height) })
    .map(({ data, options }) => ({ pixels: { width, height, data }, options })),
);

// ---------------------------------------------------------------------------------------------
// Hostile input
// ---------------------------------------------------------------------------------------------

type Thunk = () => unknown;

// Picks one factory and builds its value only when the property reads it. fast-check inspects
// every value it stores (`"clone" in value`, and `.map` does the same), and that throws on a
// revoked or throwing Proxy. Here it stores a placeholder, so it never touches the hostile value.
// A new value is built on each read, which also keeps typed arrays from being shared between runs.
class FactoryArbitrary extends fc.Arbitrary<unknown> {
  constructor(private readonly factories: readonly Thunk[]) {
    super();
  }

  generate(mrng: Parameters<fc.Arbitrary<unknown>["generate"]>[0]): fc.Value<unknown> {
    const index = mrng.nextInt(0, this.factories.length - 1);
    const factory = this.factories[index] as Thunk;
    return new fc.Value<unknown>(undefined, index, () => factory());
  }

  canShrinkWithoutContext(_value: unknown): _value is unknown {
    return false;
  }

  shrink(): fc.Stream<fc.Value<unknown>> {
    return fc.Stream.nil();
  }
}

const fromThunks = (...thunks: Thunk[]): fc.Arbitrary<unknown> => new FactoryArbitrary(thunks);

// A getter that throws. Not enumerable, so fast-check can still print a failing case.
const withThrowingGetter = (base: object, key: string): object =>
  Object.defineProperty({ ...base }, key, {
    get(): never {
      throw new Error(`hostile read of ${key}`);
    },
    enumerable: false,
    configurable: true,
  });

// A revoked Proxy throws on every trap, symbol reads included. fast-check reads
// `Symbol.for("fast-check/cloneMethod")` on every value it holds (`in` operator), so a revoked
// Proxy must never be a generated value. It only appears inside a plain object that a factory
// builds, and fast-check holds that object instead.
const revokedProxy = (): object => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
};
// Every trap throws for string keys, which is what photoToSprite reads ("width", "data", ...).
// Symbol keys pass through quietly, because fast-check probes them on each value it holds.
const throwingProxy = (): object => {
  const fail = (): never => {
    throw new Error("hostile proxy trap");
  };
  return new Proxy(
    {},
    {
      get: (_target, prop) => (typeof prop === "symbol" ? undefined : fail()),
      has: (_target, prop) => (typeof prop === "symbol" ? false : fail()),
      getOwnPropertyDescriptor: (_target, prop) => (typeof prop === "symbol" ? undefined : fail()),
      ownKeys: fail,
      getPrototypeOf: () => null,
    },
  );
};
// Real typed array, but an own `length` property that lies about the size.
class ByteSubclass extends Uint8Array {}
const lyingBytes = (realLength: number, claimedLength: number): Uint8Array =>
  Object.defineProperty(new ByteSubclass(realLength), "length", { value: claimedLength });

const hostileScalars: Thunk[] = [
  () => null,
  () => undefined,
  () => 0,
  () => -0,
  () => -1,
  () => 1.5,
  () => 7,
  () => 8,
  () => 16,
  () => Number.NaN,
  () => Number.POSITIVE_INFINITY,
  () => Number.NEGATIVE_INFINITY,
  () => 9_007_199_254_740_992,
  () => "",
  () => "8",
  () => "16",
  () => "true",
  () => true,
  () => false,
  () => 5n,
  () => Symbol("hostile"),
  () => () => 1,
  () => [],
  () => [1, 2, 3],
  () => ({}),
  () => Object(8),
  () => new Uint8Array(4),
  () => new ArrayBuffer(16),
  throwingProxy,
];

const arbHostileScalar: fc.Arbitrary<unknown> = fc.oneof(
  { weight: 4, arbitrary: fromThunks(...hostileScalars) },
  { weight: 1, arbitrary: fc.anything() },
);

const arbDimensionLike: fc.Arbitrary<unknown> = fc.oneof(
  { weight: 2, arbitrary: fc.integer({ min: 1, max: 4 }) },
  { weight: 3, arbitrary: arbHostileScalar },
);

const smallPixels = (width: number, height: number): PixelBuffer => ({
  width,
  height,
  data: new Uint8Array(width * height * 4),
});

// Values that are not valid RGBA data for a buffer that needs `length` bytes.
const badDataFor = (length: number): fc.Arbitrary<unknown> =>
  fromThunks(
    () => new Uint16Array(length),
    () => new Float32Array(length),
    () => new Int8Array(length),
    () => new ArrayBuffer(length),
    () => new DataView(new ArrayBuffer(length)),
    () => Array.from({ length }, () => 0),
    () => "x".repeat(length),
    () => new Proxy(new Uint8Array(length), {}),
    () => new Uint8Array(length + 1),
    () => new Uint8Array(Math.max(length - 1, 0)),
    () => new Uint8Array(0),
    () => new Uint8ClampedArray(length + 4),
    // The intrinsic length is right and `length` lies: the pipeline must trust the intrinsic one.
    () => lyingBytes(length, 1_000_000),
    // The intrinsic length is wrong and `length` claims the right one.
    () => lyingBytes(length + 4, length),
    () => null,
    () => 7,
  );

const arbSmallDims = fc.tuple(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 1, max: 4 }));

const arbBadDataPixels: fc.Arbitrary<unknown> = arbSmallDims.chain(([width, height]) =>
  badDataFor(width * height * 4).map((data) => ({ width, height, data })),
);

const arbHostileRecord: fc.Arbitrary<unknown> = fc.record(
  {
    width: arbDimensionLike,
    height: arbDimensionLike,
    data: fc.oneof(
      { weight: 2, arbitrary: fc.uint8Array({ minLength: 0, maxLength: 64 }) },
      { weight: 3, arbitrary: arbHostileScalar },
    ),
  },
  { requiredKeys: [] },
);

const arbThrowingPixels: fc.Arbitrary<unknown> = fc
  .constantFrom(["width"], ["height"], ["data"], ["width", "height"], ["width", "height", "data"])
  .map((keys) =>
    keys.reduce<object>((base, key) => withThrowingGetter(base, key), smallPixels(2, 2)),
  );

// Claims far above the pixel limit with almost no data: the limit check must come first.
const arbOversizedPixels: fc.Arbitrary<unknown> = fc
  .oneof(
    fc.tuple(
      fc.integer({ min: 4097, max: 1_000_000_000 }),
      fc.integer({ min: 4097, max: 1_000_000_000 }),
    ),
    fc.constantFrom<readonly [number, number]>(
      [9_007_199_254_740_991, 1],
      [4096, 4097],
      [4097, 4096],
      [1, 16_777_217],
      [16_777_217, 1],
    ),
  )
  .chain(([width, height]) =>
    fc
      .constantFrom(
        () => ({ width, height, data: new Uint8Array(4) }),
        () => withThrowingGetter({ width, height }, "data"),
      )
      .map((make) => make()),
  );

const arbProxyPixels: fc.Arbitrary<unknown> = fromThunks(
  throwingProxy,
  () => new Proxy(smallPixels(2, 2), {}),
  () => new Proxy(smallPixels(2, 2), { get: () => undefined }),
  () => ({ width: 2, height: 2, data: new Proxy(new Uint8Array(16), {}) }),
  () => ({ width: 2, height: 2, data: revokedProxy() }),
  () => ({ width: revokedProxy(), height: 2, data: new Uint8Array(16) }),
  () => ({ width: 2, height: revokedProxy(), data: new Uint8Array(16) }),
  () => ({ width: 2, height: 2, data: throwingProxy() }),
);

// Anything at all in the `pixels` slot, including values that throw when read.
export const arbHostilePixels: fc.Arbitrary<unknown> = fc.oneof(
  { weight: 3, arbitrary: arbHostileScalar },
  { weight: 3, arbitrary: arbHostileRecord },
  { weight: 2, arbitrary: arbThrowingPixels },
  { weight: 2, arbitrary: arbProxyPixels },
  { weight: 2, arbitrary: arbOversizedPixels },
  { weight: 3, arbitrary: arbBadDataPixels },
);

const arbCropNumber: fc.Arbitrary<unknown> = fc.oneof(
  { weight: 3, arbitrary: fc.integer({ min: -5, max: 50 }) },
  { weight: 1, arbitrary: fc.constantFrom(0.5, 1.5, Number.NaN, 1e9, "1", null) },
  { weight: 1, arbitrary: arbHostileScalar },
);

const arbHostileCrop: fc.Arbitrary<unknown> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record(
      { x: arbCropNumber, y: arbCropNumber, side: arbCropNumber },
      { requiredKeys: [] },
    ),
  },
  {
    weight: 2,
    arbitrary: fc
      .constantFrom("x", "y", "side")
      .map((key) => withThrowingGetter({ x: 0, y: 0, side: 1 }, key)),
  },
  { weight: 2, arbitrary: arbHostileScalar },
);

const arbHostileSize: fc.Arbitrary<unknown> = fc.oneof(
  {
    weight: 3,
    arbitrary: fromThunks(
      () => 7,
      () => "8",
      () => Number.NaN,
      () => 0,
      () => -8,
      () => 8.5,
      () => null,
      () => [],
      () => ({}),
      () => 8,
      () => 16,
      () => undefined,
    ),
  },
  { weight: 1, arbitrary: arbHostileScalar },
);

const arbHostileFlag: fc.Arbitrary<unknown> = fc.oneof(
  {
    weight: 3,
    arbitrary: fromThunks(
      () => 1,
      () => 0,
      () => "true",
      () => "",
      () => null,
      () => ({}),
      () => true,
      () => false,
      () => undefined,
    ),
  },
  { weight: 1, arbitrary: arbHostileScalar },
);

const arbHostileOptionsRecord: fc.Arbitrary<unknown> = fc.record(
  { size: arbHostileSize, visibleShadesOnly: arbHostileFlag, crop: arbHostileCrop },
  { requiredKeys: [] },
);

const arbThrowingOptions: fc.Arbitrary<unknown> = fc
  .constantFrom(["size"], ["visibleShadesOnly"], ["crop"], ["size", "visibleShadesOnly", "crop"])
  .map((keys) =>
    keys.reduce<object>((base, key) => withThrowingGetter(base, key), {
      size: 8,
      visibleShadesOnly: false,
      crop: { x: 0, y: 0, side: 1 },
    }),
  );

const arbProxyOptions: fc.Arbitrary<unknown> = fromThunks(
  throwingProxy,
  () => new Proxy({ size: 8 }, {}),
  () => ({ size: 8, crop: revokedProxy() }),
  () => ({ size: revokedProxy() }),
  () => ({ visibleShadesOnly: revokedProxy() }),
  () => ({ crop: throwingProxy() }),
);

// Anything at all in the `options` slot, including values that throw when read.
export const arbHostileOptions: fc.Arbitrary<unknown> = fc.oneof(
  { weight: 3, arbitrary: arbHostileScalar },
  { weight: 4, arbitrary: arbHostileOptionsRecord },
  { weight: 2, arbitrary: arbThrowingOptions },
  { weight: 2, arbitrary: arbProxyOptions },
);
