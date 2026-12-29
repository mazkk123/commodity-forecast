import { useState, type ReactNode } from 'react';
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

/** A card that starts closed, for detail most people can skip. */
export function Foldout({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginBottom: 12 }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}
        style={{ minHeight: 48, justifyContent: 'space-between', alignItems: 'center', flexDirection: 'row', backgroundColor: t.card,
          borderRadius: 12, paddingHorizontal: 16, marginBottom: open ? 12 : 0 }}>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: t.series, fontSize: 15 }}>{open ? 'Hide' : 'Show'}</Text>
      </Pressable>
      {open && children}
    </View>
  );
}

/** Pick one of a few options. */
export function Chips<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
      {options.map((o) => (
        <Pressable key={o.id} onPress={() => onChange(o.id)} accessibilityRole="button" accessibilityState={{ selected: o.id === value }}
          style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, justifyContent: 'center',
            borderColor: o.id === value ? t.series : t.line, backgroundColor: t.card }}>
          <Text style={{ color: o.id === value ? t.series : t.text, fontSize: 15, fontWeight: o.id === value ? '600' : '400' }}>{o.label}</Text>
        </Pressable>
      ))}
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
