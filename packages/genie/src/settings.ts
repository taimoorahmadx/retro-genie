import type { Setting } from "./director";

// What each setting looks like (D-110, D-111). Palette ids are console palettes, label styles are
// schema label style ids, tilesets are asset-library tile id prefixes (phase 3 adds more).
export interface SettingDef {
  readonly id: Setting;
  readonly palette: string;
  readonly labelStyle: string;
  readonly tileset: string;
}

const def = (id: Setting, palette: string, labelStyle: string, tileset: string): SettingDef => ({
  id,
  palette,
  labelStyle,
  tileset,
});

export const SETTING_TABLE: Readonly<Record<Setting, SettingDef>> = Object.freeze({
  swamp: def("swamp", "swamp_green", "moonlit_forest", "forest"),
  space: def("space", "deep_space", "plain_cart", "night_sky"),
  lava: def("lava", "lava_red", "candle_glow", "graveyard"),
  snow: def("snow", "snow_white", "plain_cart", "graveyard"),
  castle: def("castle", "haunted_purple", "haunted_manor", "crypt"),
  forest: def("forest", "graveyard_green", "moonlit_forest", "forest"),
  graveyard: def("graveyard", "graveyard_green", "haunted_manor", "graveyard"),
  ocean: def("ocean", "ocean_blue", "plain_cart", "night_sky"),
  desert: def("desert", "desert_gold", "pumpkin_patch", "graveyard"),
  candy: def("candy", "candy_pink", "candle_glow", "crypt"),
  city: def("city", "bone_white", "plain_cart", "crypt"),
  night: def("night", "mystic_purple", "moonlit_forest", "night_sky"),
});
