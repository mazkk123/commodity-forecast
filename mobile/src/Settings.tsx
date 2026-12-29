import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CurrencyButton } from './currency';
import { DateButton } from './dates';
import { chooseLook, useLook, useTheme } from './theme';
import { Chips, Group, Sheet } from './ui';

/** One button for every choice, so the screens stay clear. `children`: choices for this screen only. */
export function Settings({ label, title, children }: { label: string; title: string; children?: ReactNode }) {
  const t = useTheme();
  const look = useLook();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button"
        style={{ minHeight: 48, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, justifyContent: 'center' }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: '600' }}>{label}</Text>
      </Pressable>
      <Sheet title={title} open={open} onClose={() => setOpen(false)}>
        {children}
        <Group title="Theme">
          <Chips value={look} onChange={chooseLook} options={[{ id: 'auto', label: 'Same as phone' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]} />
        </Group>
        <Group title="Currency and dates">
          <View style={{ flexDirection: 'row', gap: 8 }}><CurrencyButton /><DateButton /></View>
        </Group>
      </Sheet>
    </>
  );
}
