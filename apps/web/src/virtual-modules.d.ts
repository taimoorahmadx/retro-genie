declare module "virtual:retrogenie-cartridges" {
  export const cartridgeSlugs: readonly string[];
  export const cartridgeLoaders: Record<string, () => Promise<{ readonly cartridge: unknown }>>;
}

