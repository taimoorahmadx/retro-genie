import type { Setting } from "./director";

// What each setting looks like (D-110, D-111). Palette ids are console palettes, label styles are
// schema label style ids, tilesets are asset-library tileset ids (the part of a tile id before the dot).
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
  swamp: def("swamp", "swamp_green", "moonlit_forest", "swamp"),
  space: def("space", "deep_space", "plain_cart", "space"),
  lava: def("lava", "lava_red", "candle_glow", "lava"),
  snow: def("snow", "snow_white", "plain_cart", "snow"),
  castle: def("castle", "haunted_purple", "haunted_manor", "castle"),
  forest: def("forest", "graveyard_green", "moonlit_forest", "forest"),
  graveyard: def("graveyard", "graveyard_green", "haunted_manor", "graveyard"),
  ocean: def("ocean", "ocean_blue", "plain_cart", "ocean"),
  desert: def("desert", "desert_gold", "pumpkin_patch", "desert"),
  candy: def("candy", "candy_pink", "candle_glow", "candy"),
  city: def("city", "bone_white", "plain_cart", "city"),
  night: def("night", "mystic_purple", "moonlit_forest", "night_sky"),
});
