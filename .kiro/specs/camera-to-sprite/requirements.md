# Requirements Document

## Introduction

Spec CS (Phase 3, "Camera-to-sprite") turns a photo into a four-shade sprite and builds the edit operations that put the sprite into a game. It owns `packages/camera`: pure, integer-only image functions with no DOM access. The capture UI, the selfie modal, and the final hook into `apps/web` belong to the web app and are not part of this spec.

This spec is lean (credit plan D-86) and is the spec-driven half of the Spec vs Vibe experiment (`docs/kiro/experiments/spec-vs-vibe.md`). It specifies one dither mode, Atkinson error diffusion. The ordered (Bayer 4 × 4) mode is the vibe-coded half and is not specified here. The dither step takes a square grid of 8-bit gray values and returns a square grid of shades, so a second mode can later replace it without changing any other step.

Console limits and the tile format are named, not copied: they live in `console-spec.md` and `packages/console`. The recipe shapes and the edit operation format live in `packages/schema`. The numbers that belong to this spec (the photo pixel limit, the luma weights, the percentiles, the shade levels) are stated below.

**Assumptions (not requirements).**
- D-09 is decided: shade 0 is transparent on the console. Whether a camera sprite should avoid transparent pixels is the caller's choice, made with the `visibleShadesOnly` option (R1). The default dither (Atkinson or Bayer) is chosen by the experiment, outside this spec.
- `packages/camera` imports only `@retrogenie/console` in its source files, as `docs/architecture.md` section 12 requires. Its test files may import `@retrogenie/schema` through a `devDependency` to prove that the edit operations of R4 are accepted by the real `applyOps`. No source file imports `@retrogenie/schema`, so the dependency rules in `tech-conventions.md` hold for the shipped package.
- `apps/web` provides the pixels (from `getUserMedia` or a file input) and passes the resulting edit operations to `applyOps` with its own context.

## Glossary

- **Photo_Pipeline**: the pure functions in `packages/camera` that turn a Pixel_Buffer into Sprite_Tiles, with `photoToSprite(pixels, options)` as the entry point.
- **Pixel_Buffer**: a plain object `{ width, height, data }` where `data` is a `Uint8Array` or `Uint8ClampedArray` of RGBA bytes, 4 bytes per pixel, row-major, from the top-left corner.
- **Shade**: a pixel index from 0 (lightest) to 3 (darkest), as defined in `console-spec.md`.
- **Sprite_Tiles**: the output of `photoToSprite`: a `size` (8 or 16) and a list of tiles. Each tile holds 64 Shade values, row-major, in the layout that `packTile` in `@retrogenie/console` accepts. A size of 8 has 1 tile and a size of 16 has 4 tiles.
- **Metasprite_Order**: the tile order of the console `metaSprite` function: top-left, top-right, bottom-left, bottom-right.
- **Crop_Square**: the square region of the Pixel_Buffer that the Photo_Pipeline reads.
- **Luma**: an integer from 0 (black) to 255 (white) computed from one pixel.
- **Photo_Pixels_Max**: the largest number of pixels (width times height) that `photoToSprite` accepts, 16,777,216.
- **Camera_Error**: an object `{ code }` returned in the error side of a `Result` (the `Result` type of `@retrogenie/console`). Codes are `bad_dimensions`, `too_many_pixels`, `bad_data`, `bad_data_length`, `bad_options`, `bad_crop`, `unknown_slot`, `size_mismatch`, `bad_tiles`, and `tile_bank_full`.
- **Sprite_Recipe_View**: the minimal structural type that `spriteToEditOps` reads from a recipe: `player.artSlot`, `player.size`, `assets` (each with `id` and `kind`), and `artSlots` (each with `id` and `frames`). It is declared in `packages/camera` and is not a schema type.
- **Sprite_Edit_Op**: the structural type of an edit operation that `spriteToEditOps` returns: an `add` operation or a `set` operation, in the JSON form that `parseOps` in `packages/schema` accepts.
- **Sprite_Op_Builder**: the `spriteToEditOps(tiles, recipe, options)` function in `packages/camera`.
- **Target_Slot**: the art slot of the recipe that receives the sprite.

## Requirements

### Requirement 1: Photo to sprite conversion

**User Story:** As a player, I want a photo turned into a small four-shade sprite, so that I can put my own face into my game.

#### Acceptance Criteria

1. WHEN `photoToSprite(pixels, options)` receives a valid Pixel_Buffer and valid options, THE Photo_Pipeline SHALL return an ok result that holds Sprite_Tiles whose `size` equals the `size` option (8 or 16, default 16 when `size` is absent) and whose tile list holds 1 tile for size 8 and 4 tiles for size 16, in Metasprite_Order.
2. THE Photo_Pipeline SHALL fill the pixel grid of the Sprite_Tiles completely: each tile holds exactly 64 Shade values, so the grid is exactly `size` × `size` for every valid input.
3. THE Photo_Pipeline SHALL run these steps in this order: Crop_Square, alpha composite and Luma, contrast stretch, downscale (all in R2), then dither (R3).
4. THE Photo_Pipeline SHALL, for all Pixel_Buffers that it accepts and all valid options, output only Shades that are integers from 0 to 3, or integers from 1 to 3 when `visibleShadesOnly` is true (CS-P1).
5. THE Photo_Pipeline SHALL, for all Pixel_Buffers that it accepts and all valid options, return deeply equal Sprite_Tiles on two successive calls with the same input and the same options (CS-P1).
6. THE Photo_Pipeline SHALL use integer arithmetic only: addition, subtraction, multiplication, bit operations, and division whose rounding rule is stated in this document. It SHALL NOT read a clock, SHALL NOT use a random source, and SHALL NOT call `Math.sin`, `Math.cos`, `Math.pow`, `Math.exp`, or any other `Math` function whose results can differ between browser engines, so the same input gives the same output on every host.
7. THE `visibleShadesOnly` option SHALL default to false when it is absent. WHEN `visibleShadesOnly` is true, THE Photo_Pipeline SHALL replace every Shade 0 produced by the dither step with Shade 1 after dithering, so that the output equals the output with `visibleShadesOnly` false, with each 0 replaced by 1 (CS-P1).
8. THE Photo_Pipeline SHALL leave the Pixel_Buffer, its `data`, and the options object unchanged, SHALL keep no reference to them after the call returns, and SHALL return Sprite_Tiles that share no memory with `data`.
9. IF `pixels` is not an object, or `width` or `height` is not a positive safe integer (it is zero, negative, fractional, `NaN`, or infinite, or it is not a number), THEN THE Photo_Pipeline SHALL return the error `bad_dimensions`.
10. IF `width` times `height` is larger than Photo_Pixels_Max, THEN THE Photo_Pipeline SHALL return the error `too_many_pixels` before it reads any byte of `data`.
11. IF `data` is not a `Uint8Array` or a `Uint8ClampedArray`, THEN THE Photo_Pipeline SHALL return the error `bad_data`. IF `data` is one of those types and its length is not exactly `width` × `height` × 4, THEN THE Photo_Pipeline SHALL return the error `bad_data_length`.
12. IF `options` is neither `undefined` nor an object, or the `size` option is present and is not 8 or 16, or the `visibleShadesOnly` option is present and is not a boolean, THEN THE Photo_Pipeline SHALL return the error `bad_options`. An `options` value of `undefined` is valid and means all defaults. Properties of `options` other than `size`, `visibleShadesOnly`, and `crop` SHALL be ignored.
13. THE Photo_Pipeline SHALL check the errors of criteria 9 to 12 in the order of those criteria (within criterion 11, `bad_data` before `bad_data_length`) and SHALL return the first error found.
14. IF reading a property of `pixels` or `options` throws, THEN THE Photo_Pipeline SHALL treat that property as invalid and return the error that criteria 9 to 12 assign to that property. FOR ALL values of any type passed as `pixels` or `options`, including `null`, `undefined`, and objects whose properties throw when read, `photoToSprite` SHALL return either an ok result that meets criteria 1 to 8 or an error result that meets criteria 9 to 13 or R2 criterion 3, and SHALL NOT throw (CS-P1).

### Requirement 2: Crop, grayscale, contrast stretch, and downscale

**User Story:** As a player, I want the photo cropped, brightened to use the full range, and shrunk to sprite size, so that my face still reads in 16 × 16 pixels.

#### Acceptance Criteria

1. WHERE the `crop` option is absent, THE Photo_Pipeline SHALL use the center square as the Crop_Square: side `s` equals the smaller of `width` and `height`, left edge equals the floor of (`width` − `s`) / 2, and top edge equals the floor of (`height` − `s`) / 2.
2. WHERE the `crop` option `{ x, y, side }` is present, THE Photo_Pipeline SHALL use the square with its top-left corner at (`x`, `y`) and edge length `side` as the Crop_Square.
3. IF the `crop` option is present and any of `x`, `y`, or `side` is not an integer, `side` is below 1, `x` or `y` is below 0, `x` + `side` is above `width`, or `y` + `side` is above `height`, THEN THE Photo_Pipeline SHALL return the error `bad_crop`, SHALL return no sprite data, and SHALL leave the input Pixel_Buffer unchanged. THE Photo_Pipeline SHALL check `bad_crop` after the checks of R1 criteria 9 to 12.
4. WHEN the Photo_Pipeline processes the Crop_Square, THE Photo_Pipeline SHALL first composite each pixel over opaque white with integer math: each color channel `c` with alpha `a` (0 to 255) becomes the floor of (`c` × `a` + 255 × (255 − `a`)) / 255, so a fully transparent pixel becomes white.
5. WHEN the Photo_Pipeline has composited a pixel, THE Photo_Pipeline SHALL compute its Luma as the floor of (77 × red + 150 × green + 29 × blue + 128) / 256, giving an integer from 0 to 255.
6. THE Photo_Pipeline SHALL compute the low level of the contrast stretch as the smallest integer `v` from 0 to 255 for which the number of Crop_Square pixels with Luma at most `v`, times 100, is at least 2 times the number of Crop_Square pixels. THE Photo_Pipeline SHALL compute the high level in the same way with 98 in place of 2. Both levels SHALL be computed from the Luma values of criterion 5, before any stretching.
7. WHEN the high level is greater than the low level, THE Photo_Pipeline SHALL stretch each Luma value `l` to 0 if `l` is at most the low level, to 255 if `l` is at least the high level, and otherwise to the floor of (`l` − low) × 255 / (high − low).
8. WHEN the high level equals the low level (for example, a uniform image), THE Photo_Pipeline SHALL leave every Luma value unchanged and SHALL continue without an error.
9. THE Photo_Pipeline SHALL downscale the stretched Crop_Square, of side `s`, to a `size` × `size` grid by area average. For target column `tx`, the source columns run from `x0` (the floor of `tx` × `s` / `size`) up to but not including the larger of `x0` + 1 and the floor of (`tx` + 1) × `s` / `size`. For target row `ty`, the source rows run from `y0` (the floor of `ty` × `s` / `size`) up to but not including the larger of `y0` + 1 and the floor of (`ty` + 1) × `s` / `size`. The target value is the floor of (2 × the sum of the source values in the box + the box pixel count) / (2 × the box pixel count), where the box pixel count is the number of source columns times the number of source rows.
10. WHEN the Photo_Pipeline downscales an accepted Pixel_Buffer, THE Photo_Pipeline SHALL output exactly `size` × `size` integers, each from 0 to 255, ordered row by row from the top row, including when `s` is smaller than `size`.

### Requirement 3: Atkinson dithering to four shades

**User Story:** As a player, I want the gray picture turned into four shades with a dither that keeps highlights bright, so that my sprite looks like a Game Boy picture.

#### Acceptance Criteria

1. THE Photo_Pipeline SHALL dither the `size` × `size` grid of R2 criterion 9 (`size` is 8 or 16) with Atkinson error diffusion, using the four levels 255, 170, 85, and 0 for Shades 0, 1, 2, and 3. The working value of each cell SHALL start as the integer value of that cell in the input grid.
2. THE Photo_Pipeline SHALL visit the grid row by row from the top row to the bottom row, and each row from the left cell to the right cell. It SHALL NOT alternate direction between rows.
3. WHEN the Photo_Pipeline visits a cell, THE Photo_Pipeline SHALL clamp the working value of that cell, including all error shares added to it before the visit, to the range 0 to 255. It SHALL then choose Shade 0 if the clamped value is at least 213, else Shade 1 if it is at least 128, else Shade 2 if it is at least 43, else Shade 3.
4. WHEN the Photo_Pipeline has chosen a Shade for a cell, THE Photo_Pipeline SHALL compute the error as the clamped value minus the level of that Shade, and SHALL compute the share as the error divided by 8 with the result rounded toward zero (an error of -7 gives a share of 0, and an error of 42 gives a share of 5).
5. WHEN the Photo_Pipeline has computed the share of a cell at column `x` and row `y`, THE Photo_Pipeline SHALL add the share to the working value of each of these six cells: (`x` + 1, `y`), (`x` + 2, `y`), (`x` − 1, `y` + 1), (`x`, `y` + 1), (`x` + 1, `y` + 1), and (`x`, `y` + 2). THE Photo_Pipeline SHALL discard the share for any of the six cells that lies outside the grid. THE Photo_Pipeline SHALL NOT clamp a working value when it adds a share, so that clamping happens only when the cell is visited (criterion 3).
6. THE Photo_Pipeline SHALL leave the input grid unchanged, and SHALL return a new grid that shares no memory with the input grid.
7. FOR ALL grids of `size` × `size` integers from 0 to 255 with `size` 8 or 16, THE dither step SHALL return a grid of the same `size` × `size` that holds only integers from 0 to 3.
8. FOR ALL grids of `size` × `size` integers from 0 to 255 with `size` 8 or 16, THE dither step SHALL return equal grids on two successive calls with the same input.
9. FOR ALL cells of a grid in which every value is 255, THE dither step SHALL return Shade 0, and FOR ALL cells of a grid in which every value is 0, THE dither step SHALL return Shade 3.

### Requirement 4: Sprite assignment as edit operations

**User Story:** As a player, I want my new sprite put into my game's hero art slot, so that the game shows my face without any other change.

#### Acceptance Criteria

1. THE Sprite_Op_Builder SHALL be exported from `packages/camera` as `spriteToEditOps(tiles, recipe, options)`. It SHALL read the recipe only through Sprite_Recipe_View and SHALL return a `Result` whose ok value is a list of Sprite_Edit_Op and whose error value is a Camera_Error.
2. THE `packages/camera` source files SHALL import nothing from `@retrogenie/schema`, SHALL declare Sprite_Recipe_View and Sprite_Edit_Op locally under those names, and SHALL not hardcode any art slot id.
3. WHEN `options` is `undefined`, `null`, or has no `slotId`, THE Sprite_Op_Builder SHALL use the art slot named by `recipe.player.artSlot` as the Target_Slot and SHALL require 1 tile when `recipe.player.size` is 8 and 4 tiles when it is 16. WHERE the options hold a `slotId` that is a string, THE Sprite_Op_Builder SHALL use the art slot with that id as the Target_Slot and SHALL require as many tiles as the first frame of that slot lists.
4. IF no art slot in the recipe has the id of the Target_Slot, OR the Target_Slot has no first frame, OR `options.slotId` is present and is not a string, OR the recipe does not provide the art slot list and `player` fields that Sprite_Recipe_View needs, THEN THE Sprite_Op_Builder SHALL return the error `unknown_slot` and no operations.
5. IF the number of tiles in `tiles` differs from the required number of tiles, THEN THE Sprite_Op_Builder SHALL return the error `size_mismatch` and no operations.
6. IF `tiles` is not a valid Sprite_Tiles value (a `size` other than 8 or 16, a tile count that does not match `size`, a tile that does not hold 64 values, or a value that is not an integer from 0 to 3), THEN THE Sprite_Op_Builder SHALL return the error `bad_tiles` and no operations.
7. IF the number of assets of kind `tile` in the recipe plus the number of tiles in `tiles` is above the tile bank limit of `@retrogenie/console`, THEN THE Sprite_Op_Builder SHALL return the error `tile_bank_full` and no operations.
8. WHEN no error applies, THE Sprite_Op_Builder SHALL return one `add` operation per tile, in Metasprite_Order, followed by one `set` operation. Each `add` operation has the path `["assets"]` and an entry `{ id, kind: "tile", rows }`, where `rows` holds 8 strings of 8 digits from 0 to 3, taken row by row from the tile. The `set` operation has the path `["artSlots", <Target_Slot id>, "frames"]` and a value that holds exactly one frame, which lists the new tile ids in Metasprite_Order.
9. THE Sprite_Op_Builder SHALL name the new tile assets `cam_<n>`, using the lowest whole numbers `n` from 0 upward for which no asset of the recipe (of any kind) has the id `cam_<n>`, assigned in ascending order to the tiles in Metasprite_Order. The ids SHALL depend on nothing but the recipe's asset ids, so the same `tiles` and the same recipe always give the same operations.
10. FOR ALL recipes, the ids of criterion 9 SHALL be unique among themselves, SHALL differ from every asset id already in the recipe, and SHALL be valid ids under the id rules of `packages/schema` (including the maximum id length of 24 characters).
11. THE Sprite_Op_Builder SHALL leave `tiles`, `recipe`, and `options` deeply equal to their values before the call, and FOR ALL values of any type passed as `tiles`, `recipe`, or `options`, SHALL return a `Result` and SHALL NOT throw.
12. FOR ALL four seed recipes in `templates/`, with Sprite_Tiles of the size that the recipe's `player.size` requires, `applyOps` from `@retrogenie/schema` (called with `standInSizeFns`) SHALL accept the operations that `spriteToEditOps` returns, SHALL produce a recipe that passes the schema validator, and SHALL produce a Target_Slot with one frame that lists the new tile assets, whose rows match the shades of `tiles`. This check SHALL live in test files only, which import `@retrogenie/schema` as a dev dependency.
13. IF more than one error applies to the same call, THEN THE Sprite_Op_Builder SHALL return the first error in this order: `bad_tiles`, `unknown_slot`, `size_mismatch`, `tile_bank_full`.

## Out of scope

- Camera capture, permission prompts, the selfie modal, the live palette preview, and drag handles for the crop: `apps/web` (spec UI, or the Phase 3 web hook). This spec has only the optional `crop` value.
- The 16 × 16 touch editor, the palette picker, and other dither modes (Bayer 4 × 4, Floyd-Steinberg): deferred ("Camera extras" in `docs/deferred.md`). The Bayer mode is the vibe-coded half of the experiment.
- Portrait-size tile images for battle screens and cartridge labels, and any sprite size other than 8 × 8 and 16 × 16.
- Removing tile assets that no slot uses any more. Each assignment replaces the Target_Slot frames and leaves the old tiles in the asset list.
- Keeping animation frames of the Target_Slot. The assignment replaces all frames with one frame.
- Sprite assignment to a slot with a different tile count than the Target_Slot requires, and creating new art slots.
- Face detection, background removal, and automatic crop to the subject.
- Packing tiles into console bytes: the caller uses `packTile` from `@retrogenie/console` when it needs bytes.
- Reading image files, decoding JPEG or PNG, and color management: these happen in the browser before the pixels reach `packages/camera`.
- Any change to `packages/schema`, `packages/console`, or `packages/engines`.
