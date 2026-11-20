// A person's picture leaves the API only as an https address; anything else (http:, javascript:, data:, protocol-relative, garbage) goes out as null. Every response that carries a person's image passes it through here.
export function httpsImage(image: string | null | undefined): string | null {
  return image?.startsWith('https://') && URL.canParse(image) ? image : null;
}
