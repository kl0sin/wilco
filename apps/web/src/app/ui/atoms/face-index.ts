/** FNV-1a over the UTF-16 code units of `text`, as an unsigned 32-bit number: the one hash behind every drawing picked from an id or a key. */
export function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

/** Picks one of the four drawings for an id (its tone is `faceTone`). */
export function faceIndex(id: string): number {
  return hash(id) % 4;
}

/** Picks one of the four tones for an id, independently of the drawing, as `tileLook` does for project tiles: sixteen looks instead of four (wave C decision 11). `ponytail:` two people can still share a look (1 in 16); an organisation-wide assignment is the upgrade if no two may. */
export function faceTone(id: string): number {
  return Math.floor(hash(id) / 4) % 4;
}
