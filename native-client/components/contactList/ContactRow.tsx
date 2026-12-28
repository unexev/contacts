import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import ContactAvatar from '../ContactAvatar';
import { contactActions } from '../../utils/contactActions';
import { ContactListItem } from '../../utils/contactList';
import { calcularEdad, edadEnFecha } from '../../utils/contactUtils';
import { toDisplayDate } from '../../utils/dates';
import { useI18n } from '../../utils/i18n';
import { useTheme } from '../../utils/theme';

type Props = {
  item: ContactListItem;
  isTablet: boolean;
  isDesktop: boolean;
  isCompact: boolean;
  avatarSize: number;
  photoUrl?: string;
  selected: boolean;
  /** Sorted by age: show it under the name. */
  showAge: boolean;
  /** Searching: show the organization the search matched. */
  showOrganization: boolean;
  onPress: () => void;
  onMore: () => void;
};

/** One contact in the list: avatar, name, the extra line for the current sort or search, and the actions button. */
export default function ContactRow({ item, isTablet, isDesktop, isCompact, avatarSize, photoUrl, selected, showAge, showOrganization, onPress, onMore }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();

  return (
    <Pressable accessibilityRole="button"
      style={({ pressed }) => [
        styles.contactItem,
        isTablet && !isDesktop && styles.contactItemTablet,
        isDesktop && styles.contactItemDesktop,
        isCompact && styles.contactItemCompact,
        { backgroundColor: pressed || selected ? colors.surface2 : colors.surface },
      ]}
      onPress={onPress}
    >
      <ContactAvatar firstName={item.first_name} surname={item.surname} size={avatarSize} photoUrl={photoUrl} />
      <View style={styles.contactInfo}>
        <Text style={[styles.contactName, isDesktop && styles.contactNameDesktop, isCompact && styles.contactNameCompact, { color: colors.text }]} numberOfLines={1}>
          {`${item.first_name ?? ''} ${item.middle_name ?? ''} ${item.surname ?? ''}`.replace(/\s+/g, ' ').trim()}
        </Text>
        {!!item.deceased && (
          <Text style={[styles.contactSecondary, { color: colors.destructiveText }]}>{t.contacts.deceased}</Text>
        )}
        {showAge && (
          <Text style={[styles.contactSecondary, { color: colors.textSecondary }]}>
            {calcularEdad(item.birthdate, t.age) ?? t.contactList.ageNotRecorded}
          </Text>
        )}
        {showOrganization && (item.achievement || item.organization_name) ? (
          <>
            {item.achievement ? (
              <Text style={[styles.contactSecondaryBlue, { color: colors.accent }]}>{item.achievement}</Text>
            ) : null}
            {item.organization_name ? (
              <Text style={[styles.contactSecondaryBlue, { color: colors.accent }, { fontWeight: '600' }]}>{item.organization_name}</Text>
            ) : null}
            {item.organization_date ? (
              <Text style={[styles.contactSecondaryLight, { color: colors.accent }]}>
                {toDisplayDate(item.organization_date)}
                {(() => {
                  if (!item.birthdate) return '';
                  const e = edadEnFecha(item.birthdate, item.organization_date);
                  if (!e) return '';
                  const parts = [];
                  if (e.years > 0) parts.push(`${e.years} ${e.years === 1 ? t.contactList.year : t.contactList.years}`);
                  if (e.months > 0) parts.push(`${e.months} ${e.months === 1 ? t.contactList.month : t.contactList.months}`);
                  if (e.days > 0) parts.push(`${e.days} ${e.days === 1 ? t.contactList.day : t.contactList.days}`);
                  return parts.length ? ` · ${parts.join(', ')}` : '';
                })()}
              </Text>
            ) : null}
          </>
        ) : null}
      </View>
      {contactActions(item.primary_phone, item.primary_email, !item.primary_phone_inactive).length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t.contactList.moreActions}: ${item.first_name} ${item.surname}`}
          hitSlop={4}
          onPress={onMore}
          style={({ pressed }) => [styles.moreButton, pressed && { backgroundColor: colors.surface2 }]}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.textSecondary} />
        </Pressable>
      ) : (
        <Ionicons name="chevron-forward" size={17} color={colors.textTertiary} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 16,
    backgroundColor: '#fff',
    minHeight: 60,
    gap: 12,
  },
  contactItemTablet: {
    paddingLeft: 20,
    paddingRight: 20,
    minHeight: 62,
  },
  contactItemDesktop: {
    paddingLeft: 32,
    paddingRight: 32,
    minHeight: 64,
  },
  contactItemCompact: { paddingVertical: 6, paddingLeft: 12, paddingRight: 12 },
  contactInfo: { flex: 1, justifyContent: 'center' },
  contactName: { fontSize: 16, fontWeight: '500', color: '#000' },
  contactNameDesktop: { fontSize: 18 },
  contactNameCompact: { fontSize: 15 },
  contactSecondary: { fontSize: 13, color: '#6C6C70', marginTop: 1 },
  contactSecondaryBlue: { fontSize: 13, color: '#0066D6', marginTop: 1 },
  contactSecondaryLight: { fontSize: 12, color: '#0066D6', marginTop: 1 },
  moreButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
});
