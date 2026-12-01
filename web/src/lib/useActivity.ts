import { useEffect, useReducer } from 'react';
import { api } from './api';
import type { Activity } from './notify';

/** Zildeki proje olayları: tek bir paylaşılan akış (üst çubuk iki yerde çizilse de istek bir kez gider), 60 saniyede bir yenilenir. */
type Feed = { items: Activity[]; unread: number };
let feed: Feed = { items: [], unread: 0 };
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

const emit = () => subs.forEach(f => f());

export async function refreshActivity() {
  try {
    const r = await api<Feed>('notifications');
    feed = { items: r.items || [], unread: r.unread || 0 };
    emit();
  } catch {
    /* bildirim alınamazsa zil eski haliyle kalır */
  }
}

export async function markActivitySeen() {
  try {
    await api('notifications_seen', { json: {} });
    feed = { items: feed.items.map(i => ({ ...i, unread: false })), unread: 0 };
    emit();
  } catch {
    /* yok */
  }
}

export function useActivity(enabled: boolean): Feed {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (!enabled) return;
    subs.add(force);
    if (subs.size === 1) {
      refreshActivity();
      timer = setInterval(() => {
        if (!document.hidden) refreshActivity();
      }, 60_000);
    }
    return () => {
      subs.delete(force);
      if (!subs.size) clearInterval(timer);
    };
  }, [enabled]);
  return feed;
}
