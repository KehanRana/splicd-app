/**
 * Browser-side storage for host tokens and participant identities (PRD §7, Token Transport).
 * Tokens arrive in the URL fragment, get moved into localStorage, and are stripped from the
 * address bar. localStorage can throw or be empty (private windows, blocked storage), so every
 * access is wrapped and callers should also keep the values in memory.
 */

export interface ParticipantIdentity {
  participantId: string;
  token: string;
}

const hostKey = (slug: string) => `splicd:host:${slug}`;
const participantKey = (slug: string) => `splicd:participant:${slug}`;

const SESSION_EVENT = "splicd:session";
// Fallback for when localStorage throws, so values still last for this visit.
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string | null): void {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage unavailable; the in-memory copy covers this visit.
  }
  window.dispatchEvent(new Event(SESSION_EVENT));
}

/** For useSyncExternalStore: fires when a session value changes in this tab or another one. */
export function subscribeToSession(onChange: () => void): () => void {
  window.addEventListener(SESSION_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SESSION_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Removes `#name=…` from the address bar and returns its value. Other fragment params are kept. */
function takeHashParam(name: string): string | null {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const value = params.get(name);
  if (value === null) return null;
  params.delete(name);
  const rest = params.toString();
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + window.location.search + (rest ? `#${rest}` : ""),
  );
  return value;
}

// Host --------------------------------------------------------------------------------------

export function saveHostToken(slug: string, token: string): void {
  write(hostKey(slug), token);
}

export function loadHostToken(slug: string): string | null {
  return read(hostKey(slug));
}

export function forgetHostToken(slug: string): void {
  write(hostKey(slug), null);
}

/** Reads `#host=…` from the URL, saves it, and removes it from the address bar. */
export function captureHostTokenFromHash(slug: string): string | null {
  const token = takeHashParam("host");
  if (token) saveHostToken(slug, token);
  return token;
}

// Participant -------------------------------------------------------------------------------

export function saveParticipant(slug: string, identity: ParticipantIdentity): void {
  write(participantKey(slug), `${identity.participantId}.${identity.token}`);
}

export function loadParticipant(slug: string): ParticipantIdentity | null {
  return decodeIdentity(read(participantKey(slug)));
}

/** The stored identity as a plain string, which is stable between reads (for useSyncExternalStore). */
export function readParticipantRaw(slug: string): string | null {
  return read(participantKey(slug));
}

export function forgetParticipant(slug: string): void {
  write(participantKey(slug), null);
}

/** Reads a personal link's `#p=<participantId>.<token>`, saves it, and removes it from the address bar. */
export function captureParticipantFromHash(slug: string): ParticipantIdentity | null {
  const identity = decodeIdentity(takeHashParam("p"));
  if (identity) saveParticipant(slug, identity);
  return identity;
}

/** UUIDs and base64url tokens never contain ".", so it's a safe separator. */
export function decodeIdentity(value: string | null): ParticipantIdentity | null {
  const [participantId, token, ...rest] = value?.split(".") ?? [];
  return participantId && token && rest.length === 0 ? { participantId, token } : null;
}

// Links -------------------------------------------------------------------------------------

export function shareLink(slug: string): string {
  return `${window.location.origin}/b/${slug}`;
}

export function hostLink(slug: string, token: string): string {
  return `${shareLink(slug)}#host=${token}`;
}

export function personalLink(slug: string, identity: ParticipantIdentity): string {
  return `${shareLink(slug)}#p=${identity.participantId}.${identity.token}`;
}
