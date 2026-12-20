// Indicators that are on but put out of sight with one press on their name (18.12, user's request): they keep their place in the bar.

import { load, save } from './storage';

export const gizliler = () => new Set(load<string[]>('studies.gizli', []));

export function gizle(id: string, hide: boolean) {
  const now = gizliler();
  if (hide === now.has(id)) return;
  if (hide) now.add(id); else now.delete(id);
  save('studies.gizli', [...now]);
}

/** What is drawn: the chosen ones without those out of sight. */
export function gorunen<T extends string>(chosen: Iterable<T>): T[] {
  const off = gizliler();
  return [...chosen].filter((id) => !off.has(id));
}
