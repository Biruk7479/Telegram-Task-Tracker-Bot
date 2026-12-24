// Data only some screens need (streaks, calendar months, the task list).
// Shown from memory or the phone's storage first, then reloaded whenever the
// screen is looked at and each time the board has synced, so a tick made
// anywhere shows up everywhere.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { fetchHabits } from './api';
import { liveHabits } from './habits';
import { nextRequest, isNewest, peek, put, subscribe } from './remote-cache';
import { loadRemoteCache, saveRemoteCache, type Session } from './storage';
import { useStore } from './store';
import type { HabitReport } from './types';

/** `key` null: nothing to load yet. */
export function useRemote<T>(key: string | null, load: (session: Session) => Promise<T>) {
  const { session, revision } = useStore();
  const data = useSyncExternalStore(subscribe, () => (key ? peek<T>(key) : undefined)) ?? null;
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);

  const reload = useCallback(async () => {
    if (!session || !key) return;
    const request = nextRequest(key);
    setLoading(true);
    try {
      const fresh = await loadRef.current(session);
      // A slower, older answer must not replace a newer one.
      if (!isNewest(key, request)) return;
      put(key, fresh);
      setFailed(false);
      saveRemoteCache(key, fresh);
    } catch {
      setFailed(true); // whatever was shown stays
    } finally {
      setLoading(false);
    }
  }, [key, session]);

  useFocusEffect(useCallback(() => {
    if (!key) return;
    let gone = false;
    (async () => {
      if (peek(key) === undefined) {
        const saved = await loadRemoteCache<T>(key);
        if (saved && !gone && peek(key) === undefined) put(key, saved);
      }
      // Just opened, with something to show: the board is about to sync, and
      // that reloads this too.
      if (!gone && (revision > 0 || peek(key) === undefined)) reload();
    })();
    return () => { gone = true; };
  }, [key, reload, revision]));

  return { data, loading, failed, reload };
}

/** Every task's streak and graph, with the ticks on screen already counted. */
export function useHabits() {
  const { board } = useStore();
  const remote = useRemote<HabitReport>('habits', fetchHabits);
  const report = useMemo(() => (remote.data ? liveHabits(remote.data, board) : null), [remote.data, board]);
  return { ...remote, report };
}
