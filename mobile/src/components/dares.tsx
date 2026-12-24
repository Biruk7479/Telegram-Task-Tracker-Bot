// The dare list (what the week's lower score gets one of, at random) and the
// dares still owed. Either of you can add, edit or remove dares; removing,
// saving an edit and marking an owed dare done each ask first.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { addDare, completeOwedDare, deleteDare, fetchDares, updateDare } from '../lib/api';
import type { Session } from '../lib/storage';
import { type as size, usePalette } from '../lib/theme';
import type { Dare, OwedDare } from '../lib/types';
import { Button, Card, Icon, T } from './ui';

const SHOWN = 6;

// Alert.alert as a promise: true when the confirm button is pressed.
const ask = (title: string, body: string, confirmLabel: string, destructive = false) =>
  new Promise<boolean>((resolve) => {
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });

export function DaresCard({ session }: { session: Session }) {
  const p = usePalette();
  const [dares, setDares] = useState<Dare[]>([]);
  const [owed, setOwed] = useState<OwedDare[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [newText, setNewText] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await fetchDares(session);
      setDares(data.dares);
      setOwed(data.owed);
    } catch {
      // Keep what is shown; the Board shows the connection state.
    } finally {
      setLoaded(true);
    }
  }, [session]);

  // Reloaded whenever the tab is opened, so the other person's changes show.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      Alert.alert('Could not save', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    const text = newText.trim();
    if (!text) return;
    run(async () => {
      const dare = await addDare(session, text);
      setDares((list) => [...list, dare]);
      setNewText('');
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const before = dares.find((d) => d._id === editing.id);
    const text = editing.text.trim();
    if (!before || !text || before.text === text) {
      setEditing(null);
      return;
    }
    if (!(await ask('Save this change?', `“${before.text}”\n→ “${text}”`, 'Save'))) return;
    run(async () => {
      const dare = await updateDare(session, editing.id, text);
      setDares((list) => list.map((d) => (d._id === dare._id ? dare : d)));
      setEditing(null);
    });
  };

  const remove = async (dare: Dare) => {
    if (!(await ask('Remove this dare?', `“${dare.text}” won’t be picked any more. Dares already owed stay owed.`, 'Remove', true))) return;
    run(async () => {
      await deleteDare(session, dare._id);
      setDares((list) => list.filter((d) => d._id !== dare._id));
    });
  };

  const markDone = async (o: OwedDare) => {
    if (!(await ask(`Did ${o.name} do it?`, `“${o.dare}” will be crossed off.`, 'Yes, done'))) return;
    run(async () => setOwed((await completeOwedDare(session, o)).owed));
  };

  const input = [styles.input, { color: p.text, borderColor: p.border, backgroundColor: p.glass }];
  const list = showAll ? dares : dares.slice(0, SHOWN);

  return (
    <Card style={{ gap: 10 }}>
      <T bold>Dares</T>
      <T size={size.sm} muted>The lower score on Monday 06:00 gets one of these at random. You can both change the list.</T>

      {owed.map((o) => (
        <View key={`${o.userId}-${o.index}`} style={[styles.owed, { borderColor: p.danger }]}>
          <View style={{ flex: 1 }}>
            <T size={size.xs} bold color={p.danger}>{o.name} owes</T>
            <T size={size.sm}>{o.dare}</T>
          </View>
          <Pressable disabled={busy} onPress={() => markDone(o)} style={[styles.doneBtn, { backgroundColor: p.good }]}>
            <T size={size.sm} bold color="#fff">Done</T>
          </Pressable>
        </View>
      ))}

      {!loaded ? <T size={size.sm} muted>Loading…</T> : null}
      {loaded && !dares.length ? <T size={size.sm} muted>The list is empty — add the first dare below.</T> : null}
      {list.map((d, i) => (
        <View key={d._id} style={[styles.row, { borderBottomColor: p.border }]}>
          <T size={size.sm} muted style={{ width: 22 }}>{i + 1}.</T>
          {editing?.id === d._id ? (
            <View style={{ flex: 1, gap: 6 }}>
              <TextInput
                autoFocus
                value={editing.text}
                maxLength={200}
                onChangeText={(text) => setEditing({ id: d._id, text })}
                onSubmitEditing={saveEdit}
                style={input}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label="Save" onPress={saveEdit} disabled={busy} style={{ flex: 1 }} />
                <Button label="Cancel" kind="ghost" onPress={() => setEditing(null)} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <>
              <Pressable style={{ flex: 1 }} onPress={() => setEditing({ id: d._id, text: d.text })}>
                <T size={size.sm}>{d.text}</T>
                {d.addedByName ? <T size={size.xs} muted>added by {d.addedByName}</T> : null}
              </Pressable>
              <Pressable hitSlop={8} onPress={() => setEditing({ id: d._id, text: d.text })} accessibilityLabel="Edit dare" style={styles.icon}><Icon name="create-outline" size={19} /></Pressable>
              <Pressable hitSlop={8} disabled={busy} onPress={() => remove(d)} accessibilityLabel="Remove dare" style={styles.icon}><Icon name="trash-outline" size={19} /></Pressable>
            </>
          )}
        </View>
      ))}
      {dares.length > SHOWN ? (
        <Pressable onPress={() => setShowAll((s) => !s)}>
          <T size={size.sm} color={p.accent} bold>{showAll ? 'Show fewer' : `Show all ${dares.length}`}</T>
        </Pressable>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput
          value={newText}
          maxLength={200}
          onChangeText={setNewText}
          onSubmitEditing={add}
          placeholder="A new dare…"
          placeholderTextColor={p.muted}
          style={[input, { flex: 1, minWidth: 0 }]}
        />
        <Button label="Add" onPress={add} disabled={busy || !newText.trim()} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { paddingHorizontal: 6, paddingVertical: 4 },
  owed: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, padding: 12 },
  doneBtn: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
});
