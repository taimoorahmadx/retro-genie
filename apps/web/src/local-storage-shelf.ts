// The browser adapter for the shelf (design C8). Each call reads window.localStorage at call
// time, so blocked or private storage throws inside the shelf's try/catch and becomes a ShelfError.
// Spec: cartridge-format, task 1.7. Requirements 4.1, 4.5.
import type { ShelfStorage } from "./shelf";

export function createLocalStorageShelf(): ShelfStorage {
  return {
    getItem: (key) => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
    removeItem: (key) => window.localStorage.removeItem(key),
    keys() {
      const storage = window.localStorage;
      const found: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key !== null) found.push(key);
      }
      return found;
    },
  };
}
