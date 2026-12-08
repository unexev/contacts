import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../utils/theme';

interface DetailInfoRowProps {
  label: string;
  value: string;
  helperText?: string | null;
  /** The first row of a card has no divider above it. */
  first?: boolean;
}

/** Label on the left, value on the right, a divider between rows: the web client's field rows. */
export default function DetailInfoRow({ label, value, helperText, first }: DetailInfoRowProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.infoRow, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
      <View style={styles.valueCol}>
        <Text style={[styles.value, { color: colors.text }]}>{value}</Text>
        {helperText ? <Text style={[styles.helperText, { color: colors.textSecondary }]}>{helperText}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10 },
  label: { fontSize: 13, flexShrink: 0, maxWidth: '45%', paddingTop: 2 },
  valueCol: { flex: 1, alignItems: 'flex-end' },
  value: { fontSize: 15, textAlign: 'right' },
  helperText: { fontSize: 12, marginTop: 2, textAlign: 'right' },
});
