/**
 * Browser-side storage for host tokens (PRD §7, Token Transport). Tokens arrive in the URL
 * fragment, get moved into localStorage, and are stripped from the address bar.
 * localStorage can throw or be empty (private windows, blocked storage), so every access is
 * wrapped and callers should also keep the token in memory.
 */

const storageKey = (slug: string) => `splicd:host:${slug}`;

export function saveHostToken(slug: string, token: string): void {
  try {
    localStorage.setItem(storageKey(slug), token);
  } catch {
    // Storage unavailable; the caller still has the token in memory for this visit.
  }
}

export function loadHostToken(slug: string): string | null {
  try {
    return localStorage.getItem(storageKey(slug));
  } catch {
    return null;
  }
}

export function forgetHostToken(slug: string): void {
  try {
    localStorage.removeItem(storageKey(slug));
  } catch {
    // Nothing to forget.
  }
}

/** Reads `#host=…` from the current URL, saves it, and removes it from the address bar. */
export function captureHostTokenFromHash(slug: string): string | null {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const token = params.get("host");
  if (!token) return null;

  saveHostToken(slug, token);
  params.delete("host");
  const rest = params.toString();
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + window.location.search + (rest ? `#${rest}` : ""),
  );
  return token;
}

export function shareLink(slug: string): string {
  return `${window.location.origin}/b/${slug}`;
}

export function hostLink(slug: string, token: string): string {
  return `${shareLink(slug)}#host=${token}`;
}
