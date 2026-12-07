// Checks the website for a newer version of the app, at most every 6 hours, and
// says where to get it. The Board shows a banner and the Widgets screen a
// button; both open the website's Download page, which installs the update.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { useCallback, useEffect, useState } from 'react';
import { DOWNLOAD_PAGE, fetchLatestRelease, isNewer, type Release } from './api';

const KEY = 'lizen.release';
const MAX_AGE = 6 * 60 * 60 * 1000;

export const currentVersion = () => Constants.expoConfig?.version ?? '0.0.0';

export const downloadPageUrl = () => `${DOWNLOAD_PAGE}?installed=${encodeURIComponent(currentVersion())}#update`;

async function latest(force: boolean): Promise<Release | null> {
  if (!force) {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { at: number; release: Release | null };
        if (Date.now() - saved.at < MAX_AGE) return saved.release;
      }
    } catch {
      // fall through to a fresh check
    }
  }
  const release = await fetchLatestRelease();
  if (release) await AsyncStorage.setItem(KEY, JSON.stringify({ at: Date.now(), release })).catch(() => {});
  return release;
}

export function useUpdateCheck() {
  const [release, setRelease] = useState<Release | null>(null);
  const [checking, setChecking] = useState(false);

  const check = useCallback(async (force = false) => {
    setChecking(true);
    try {
      setRelease(await latest(force));
    } finally {
      setChecking(false);
    }
  }, []);

  // The first check reads the 6-hour cache, so opening a screen costs nothing.
  useEffect(() => {
    let alive = true;
    latest(false).then((r) => { if (alive) setRelease(r); });
    return () => { alive = false; };
  }, []);

  const available = !!release && isNewer(release.version, currentVersion());
  return { release, available, checking, check };
}
