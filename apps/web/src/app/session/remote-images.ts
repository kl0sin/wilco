/** Whether pictures from any https host may load (the install's WILCO_REMOTE_IMAGES, from the session's answer). Off, the CSP blocks them, so the read view and the editor draw such a picture as a link to it. Its own small file: the eager session store sets it, and the drawings read it without pulling marked or Tiptap into the initial bundle. */
let allowed = false;

export const remoteImages = (): boolean => allowed;

export function allowRemoteImages(on: boolean): void {
  allowed = on;
}
