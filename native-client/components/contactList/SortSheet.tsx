import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { SortKey, SORT_OPTIONS } from '../../utils/contactList';
import { useI18n } from '../../utils/i18n';
import { useTheme } from '../../utils/theme';

/** Modal list of sort orders; picking one closes it. */
export default function SortSheet({ visible, sortKey, onSelect, onClose }: {
  visible: boolean;
  sortKey: SortKey;
  onSelect: (key: SortKey) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <Pressable accessible={false} style={[styles.modalOverlay, { backgroundColor: colors.overlay }]} onPress={onClose}>
        <View
          style={[styles.sortSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onStartShouldSetResponder={() => true}
        >
          <View style={[styles.sortHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.sortTitle, { color: colors.text }]} accessibilityRole="header">{t.contactList.sortBy}</Text>
          </View>
          {SORT_OPTIONS.map((opt, i) => {
            const selected = sortKey === opt.key;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.sortOption,
                  i < SORT_OPTIONS.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
                  pressed && { backgroundColor: colors.surface2 },
                ]}
                onPress={() => { onSelect(opt.key); onClose(); }}
              >
                <Text style={[styles.sortOptionText, { color: selected ? colors.accent : colors.text }, selected && styles.sortOptionTextSelected]}>
                  {(t.contactList as any)[opt.transKey]}
                </Text>
                {selected && <Ionicons name="checkmark" size={18} color={colors.accent} />}
              </Pressable>
            );
          })}
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  sortSheet: {
    width: '92%',
    maxWidth: 420,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sortHeader: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  sortTitle: { fontSize: 16, fontWeight: '600' },
  sortOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  sortOptionText: { flex: 1, fontSize: 15 },
  sortOptionTextSelected: { fontWeight: '600' },
});
