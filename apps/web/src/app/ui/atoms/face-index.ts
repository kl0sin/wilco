/** FNV-1a over the UTF-16 code units of `text`, as an unsigned 32-bit number: the one hash behind every drawing picked from an id or a key. */
export function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

/** Picks one of the four drawings for an id. */
export function faceIndex(id: string): number {
  return hash(id) % 4;
}
