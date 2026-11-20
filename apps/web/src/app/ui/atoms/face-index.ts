/** Picks one of the four drawings for an id: FNV-1a over its UTF-16 code units, modulo 4. */
export function faceIndex(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 4;
}
