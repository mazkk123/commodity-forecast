import { type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from './theme';

export function Card({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: t.card, borderRadius: 12, padding: 16, marginBottom: 12 }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 16, fontWeight: '600', marginBottom: 8 }}>{title}</Text>
      {children}
    </View>
  );
}

export function Row({ cells, head }: { cells: string[]; head?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 7, borderTopWidth: head ? 0 : 1, borderTopColor: t.line }}>
      {cells.map((c, i) => (
        <Text key={i} style={{
          flex: 1, fontSize: head ? 12 : 14, color: head ? t.muted : t.text,
          textAlign: i ? 'right' : 'left', fontVariant: ['tabular-nums'],
        }}>{c}</Text>
      ))}
    </View>
  );
}

/** The hosted page cannot train. It can only load the newest published forecasts. */
export function CheckForUpdate() {
  const t = useTheme();
  return (
    <Pressable onPress={() => window.location.reload()} accessibilityRole="button"
      style={{ borderColor: t.series, borderWidth: 1, borderRadius: 10, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: t.series, fontSize: 16, fontWeight: '600' }}>Load latest published forecasts</Text>
    </Pressable>
  );
}
