import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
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

/** A panel over the page. */
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const t = useTheme();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Pressable onPress={onClose} accessibilityLabel="Close" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.5)' }} />
        <View style={{ backgroundColor: t.card, borderRadius: 14, maxHeight: '80%', width: '100%', maxWidth: 420, alignSelf: 'center', padding: 16 }}>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 18, fontWeight: '700', marginBottom: 8 }}>{title}</Text>
          <ScrollView>{children}</ScrollView>
          <Pressable onPress={onClose} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>
            <Text style={{ color: t.series, fontSize: 16 }}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** A small button that opens a list to choose from. */
export function Picker({ title, label, spoken, options, value, onChange }: {
  title: string; label: string; spoken: string; value: string; onChange: (v: string) => void;
  options: { id: string; lead?: string; text: string }[];
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={spoken}
        style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: 22, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, justifyContent: 'center' }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: '600' }}>{label} ▾</Text>
      </Pressable>
      <Sheet title={title} open={open} onClose={() => setOpen(false)}>
        {options.map((o) => (
          <Pressable key={o.id} onPress={() => { onChange(o.id); setOpen(false); }} accessibilityRole="button" accessibilityState={{ selected: o.id === value }}
            style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: t.line }}>
            {!!o.lead && <Text style={{ color: t.text, width: 56, fontWeight: '600', fontSize: 15 }}>{o.lead}</Text>}
            <Text style={{ color: t.text, flex: 1, fontSize: 15 }}>{o.text}</Text>
            <Text style={{ color: t.series, fontSize: 16 }}>{o.id === value ? '✓' : ''}</Text>
          </Pressable>
        ))}
      </Sheet>
    </>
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
