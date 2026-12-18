/**
 * Generated animations run in <iframe sandbox="allow-scripts"> (no
 * allow-same-origin: an opaque origin with no access to the app) and with this
 * CSP, which blocks every network request: inline code and data: URLs only.
 */
export const ANIMATION_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:";

const META = `<meta http-equiv="Content-Security-Policy" content="${ANIMATION_CSP}">`;

/** Put the CSP meta first in <head> so it applies before any script or style. */
export function withCsp(html: string): string {
  const head = html.match(/<head[^>]*>/i);
  if (head?.index !== undefined) {
    const at = head.index + head[0].length;
    return html.slice(0, at) + META + html.slice(at);
  }
  const root = html.match(/<html[^>]*>/i);
  if (root?.index !== undefined) {
    const at = root.index + root[0].length;
    return `${html.slice(0, at)}<head>${META}</head>${html.slice(at)}`;
  }
  return `<!doctype html><html><head>${META}</head><body>${html}</body></html>`;
}

/** Cache key for an animation: same concept, same animation. */
export function animationKey(concept: string): string {
  return concept.toLowerCase().replace(/\s+/g, " ").trim();
}
