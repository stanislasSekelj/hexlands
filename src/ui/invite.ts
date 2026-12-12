// The link a host sends to friends, and the things kept in the browser for a
// room: the host's key to it, and a guest's name and token.

import type { RoomInfo } from '../net/host';
import { cleanName, isSecret, newSecret, readRoomCode } from '../net/wire';

/** The room a link points to: the page's address ends in "#room=K7MQX". */
export function roomInHash(hash: string = location.hash): string | null {
  const m = /(?:^#|&)room=([^&]*)/.exec(hash);
  return m ? readRoomCode(decodeURIComponent(m[1])) : null;
}

/**
 * Where friends can open the game. That is this page's own address, except
 * when the page was opened as "localhost", a name that means something else
 * on a friend's computer: then the server is asked for this computer's
 * addresses on the local network (scripts/host.mjs answers at /lan).
 */
export async function inviteOrigins(): Promise<string[]> {
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    try {
      const urls = (await (await fetch('/lan')).json()) as unknown;
      const good = Array.isArray(urls) ? urls.filter((u): u is string => typeof u === 'string' && /^https?:\/\/[\w.:[\]-]+$/.test(u)) : [];
      if (good.length > 0) return good;
    } catch {
      // No such page here: the game is not being served by the host script.
    }
  }
  return [location.origin];
}

export function inviteLink(origin: string, code: string): string {
  return `${origin}${location.pathname}#room=${code}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // A page served over plain http on a local network has no clipboard. The old way still works there.
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.cssText = 'position:fixed;opacity:0';
  document.body.append(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    // Not copied: the link stays on screen to be read.
  }
  area.remove();
  return copied;
}

// ── Kept in the browser ─────────────────────────────────────────────────────

const ROOM_KEY = 'hexlands.room.v1';
const GUEST_KEY = 'hexlands.guest.v1';

function read(key: string): Record<string, unknown> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The room of the saved game, if the game was played in one. */
export function savedRoom(): RoomInfo | null {
  const { code, key, owners } = read(ROOM_KEY);
  const ok = typeof code === 'string' && readRoomCode(code) === code && isSecret(key) && Array.isArray(owners);
  return ok ? { code, key, owners: owners.map((o) => (typeof o === 'string' ? o : null)) } : null;
}

export function saveRoom(info: RoomInfo | null): void {
  if (info) localStorage.setItem(ROOM_KEY, JSON.stringify(info));
  else localStorage.removeItem(ROOM_KEY);
}

/** What this browser remembers of being a guest: who, and at which room last. */
export interface GuestNote {
  /** The secret the host knows this guest by. Made the first time it is asked for. */
  token: string;
  name: string;
  /** The room last joined, so that reloading its link goes straight back in. */
  room: string | null;
}

export function guestNote(): GuestNote {
  const { token, name, room } = read(GUEST_KEY);
  const note: GuestNote = {
    token: isSecret(token) ? token : newSecret(),
    name: cleanName(name),
    room: typeof room === 'string' ? readRoomCode(room) : null,
  };
  if (note.token !== token) localStorage.setItem(GUEST_KEY, JSON.stringify(note));
  return note;
}

export function saveGuestNote(note: GuestNote): void {
  localStorage.setItem(GUEST_KEY, JSON.stringify(note));
}
