// Pull down to refresh, the same on every screen: sends waiting ticks and
// loads everything again (the screens' own data follows the board, see
// src/lib/remote.ts). Pass the result to a list's `refreshControl`.
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl } from 'react-native';
import { useStore } from '../lib/store';
import { usePalette } from '../lib/theme';

const SHOWN_MS = 600; // a quick answer still shows that something happened

export function usePull() {
  const p = usePalette();
  const { refresh } = useStore();
  const [pulling, setPulling] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const onRefresh = useCallback(async () => {
    const start = Date.now();
    setPulling(true);
    Haptics.selectionAsync().catch(() => {});
    try {
      await refresh();
    } finally {
      timer.current = setTimeout(() => setPulling(false), Math.max(0, SHOWN_MS - (Date.now() - start)));
    }
  }, [refresh]);

  return <RefreshControl refreshing={pulling} onRefresh={onRefresh} colors={[p.zen, p.lily]} tintColor={p.muted} progressBackgroundColor={p.card} />;
}
