import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Dropdown from '../Dropdown';
import DeceasedToggle from '../contact/DeceasedToggle';
import { MaritalStatus, useContacts } from '../../utils/context';
import { DEFAULT_DOC_TYPE, DOCUMENT_TYPES } from '../../utils/docTypes';
import { useI18n } from '../../utils/i18n';
import { listLabel } from '../../utils/listLabels';
import { useResponsive } from '../../utils/responsive';
import { showError } from '../../utils/showError';
import { normalizeChildrenCount, RELATIONSHIP_STATUSES, type RelationshipStatus } from '../../utils/syncMapping';
import { useTheme } from '../../utils/theme';

/** New-contact form. Starts empty each time it opens; reports the new contact's id once saved. */
export default function NewContactSheet({ visible, onClose, onCreated }: {
  visible: boolean;
  onClose: () => void;
  onCreated: (contactId: string) => void;
}) {
  const { createContact, getMaritalStatuses, addIdentityCard } = useContacts();
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const { isDesktop: wideWindow } = useResponsive();
  const insets = useSafeAreaInsets();

  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [surname, setSurname] = useState('');
  const [birthdate, setBirthdate] = useState('');
  const [gender, setGender] = useState<'MALE' | 'FEMALE' | null>(null);
  const [selectedStatusId, setSelectedStatusId] = useState<string | null>(null);
  // New contacts start as single with no children; the user changes it when known.
  const [relationshipStatus, setRelationshipStatus] = useState<RelationshipStatus | null>('SINGLE');
  const [childrenCount, setChildrenCount] = useState('0');
  const [deceased, setDeceased] = useState(false);
  const [maritalStatuses, setMaritalStatuses] = useState<MaritalStatus[]>([]);

  const [hasDoc, setHasDoc] = useState(false);
  const [docType, setDocType] = useState<string>(DEFAULT_DOC_TYPE);
  const [cardNumber, setCardNumber] = useState('');

  React.useEffect(() => {
    if (!visible) return;
    getMaritalStatuses().then(setMaritalStatuses);
    setFirstName('');
    setMiddleName('');
    setSurname('');
    setBirthdate('');
    setGender(null);
    setSelectedStatusId(null);
    setRelationshipStatus('SINGLE');
    setChildrenCount('0');
    setDeceased(false);
    setHasDoc(false);
    setDocType(DEFAULT_DOC_TYPE);
    setCardNumber('');
  }, [visible, getMaritalStatuses]);

  const formatBirthdate = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 8);
    let formatted = digits;
    if (digits.length > 4) formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    else if (digits.length > 2) formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    setBirthdate(formatted);
  };

  const handleSaveContact = async () => {
    if (!firstName.trim() || !surname.trim()) {
      showError(t.common.error, t.contacts.nameRequired);
      return;
    }
    const children = normalizeChildrenCount(childrenCount);
    if (childrenCount.trim() && children === null) {
      showError(t.common.error, t.contacts.childrenInvalid);
      return;
    }

    try {
      const newContact = await createContact({
        first_name: firstName.trim(),
        middle_name: middleName.trim() || undefined,
        surname: surname.trim(),
        birthdate: birthdate.trim() || undefined,
        gender: gender ?? undefined,
        status_id: selectedStatusId ?? undefined,
        relationship_status: relationshipStatus,
        children_count: children,
        deceased,
      });

      if (newContact) {
        if (hasDoc && cardNumber.trim()) {
          await addIdentityCard(newContact.contact_id, docType, cardNumber.trim());
        }
        onCreated(newContact.contact_id);
      } else {
        showError(t.common.error, t.contacts.createError);
      }
    } catch (error) {
      showError(t.common.error, error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Modal
      animationType="slide"
      transparent
      visible={visible}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
      <View style={[styles.sheetOverlay, { backgroundColor: colors.overlay }]}>
        <View style={[styles.sheet, { backgroundColor: colors.bg }, wideWindow ? styles.sheetDesktop : { paddingBottom: 20 + insets.bottom }]}>
          <View style={styles.sheetHandle} />
          <Text style={[styles.sheetTitle, { color: colors.text }]}>{t.contacts.newContact}</Text>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t.contacts.firstName} <Text style={[styles.required, { color: colors.destructiveText }]}>{t.common.required}</Text></Text>
            <TextInput accessibilityLabel={t.contacts.firstNamePlaceholder}
              style={[styles.input, { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.text }]}
              placeholder={t.contacts.firstNamePlaceholder}
              value={firstName}
              onChangeText={setFirstName}
              placeholderTextColor={colors.placeholder}
            />

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t.contacts.middleName}</Text>
            <TextInput accessibilityLabel={t.contacts.middleNamePlaceholder}
              style={[styles.input, { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.text }]}
              placeholder={t.contacts.middleNamePlaceholder}
              value={middleName}
              onChangeText={setMiddleName}
              placeholderTextColor={colors.placeholder}
            />

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t.contacts.surname} <Text style={[styles.required, { color: colors.destructiveText }]}>{t.common.required}</Text></Text>
            <TextInput accessibilityLabel={t.contacts.surnamePlaceholder}
              style={[styles.input, { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.text }]}
              placeholder={t.contacts.surnamePlaceholder}
              value={surname}
              onChangeText={setSurname}
              placeholderTextColor={colors.placeholder}
            />

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t.contacts.gender}</Text>
            <View style={styles.genderRow}>
              {(['MALE', 'FEMALE'] as const).map(g => (
                <Pressable accessibilityRole="button"
                  key={g}
                  style={[styles.genderChip, { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border }, gender === g && [styles.genderChipSelected, { backgroundColor: colors.accentFill }]]}
                  onPress={() => setGender(prev => prev === g ? null : g)}
                >
                  <Text style={[styles.genderChipText, { color: colors.text }, gender === g && styles.genderChipTextSelected]}>
                    {g === 'MALE' ? t.contacts.male : t.contacts.female}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t.contacts.birthdate}</Text>
            <TextInput accessibilityLabel={t.contacts.birthdatePlaceholder}
              style={[styles.input, { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.text }]}
              placeholder={t.contacts.birthdatePlaceholder}
              value={birthdate}
              onChangeText={formatBirthdate}
              placeholderTextColor={colors.placeholder}
              keyboardType={Platform.OS === 'web' ? 'default' : 'numeric'}
              maxLength={10}
            />

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t.contacts.maritalStatus}</Text>
            <Dropdown
              options={maritalStatuses.map(s => ({ label: listLabel('marital', lang, s.status_id, s.marital_status), value: s.status_id }))}
              value={selectedStatusId}
              onSelect={setSelectedStatusId}
              allowNull
            />

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t.contacts.relationshipStatus}</Text>
            <View style={styles.genderRow}>
              {RELATIONSHIP_STATUSES.map(rs => (
                <Pressable accessibilityRole="button"
                  accessibilityState={{ selected: relationshipStatus === rs }}
                  key={rs}
                  style={[styles.genderChip, { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border }, styles.relationshipChip, relationshipStatus === rs && [styles.genderChipSelected, { backgroundColor: colors.accentFill }]]}
                  onPress={() => setRelationshipStatus(prev => prev === rs ? null : rs)}
                >
                  <Text numberOfLines={2} style={[styles.genderChipText, { color: colors.text }, styles.relationshipChipText, relationshipStatus === rs && styles.genderChipTextSelected]}>
                    {rs === 'SINGLE' ? t.contacts.relationshipSingle : rs === 'PARTNERED' ? t.contacts.relationshipPartnered : t.contacts.relationshipCohabiting}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t.contacts.children}</Text>
            <TextInput accessibilityLabel={t.contacts.children}
              style={[styles.input, { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.text }]}
              placeholder={t.contacts.childrenPlaceholder}
              value={childrenCount}
              onChangeText={v => setChildrenCount(v.replace(/\D/g, '').slice(0, 2))}
              placeholderTextColor={colors.placeholder}
              keyboardType="number-pad"
              maxLength={2}
            />

            <DeceasedToggle value={deceased} onChange={setDeceased} />

            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: hasDoc }} style={styles.docToggle} onPress={() => setHasDoc(v => !v)}>
              <View style={[styles.docToggleBox, hasDoc && [styles.docToggleBoxActive, { borderColor: colors.accentFill }, { backgroundColor: colors.accentFill }]]}>
                {hasDoc && <Ionicons name="checkmark" size={14} color={colors.surface} />}
              </View>
              <Text style={[styles.docToggleLabel, { color: colors.text }, { color: colors.text }]}>{t.contacts.hasDoc}</Text>
            </Pressable>

            {hasDoc && (
              <>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t.contacts.docType}</Text>
                <Dropdown
                  options={DOCUMENT_TYPES.map(d => ({ label: (t.contactList as any)[d.labelKey], value: d.value }))}
                  value={docType}
                  onSelect={v => v && setDocType(v)}
                />

                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{t.contacts.docNumber}</Text>
                <TextInput accessibilityLabel={t.contacts.docNumberPlaceholder}
                  style={[styles.input, { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.text }]}
                  placeholder={t.contacts.docNumberPlaceholder}
                  value={cardNumber}
                  onChangeText={setCardNumber}
                  placeholderTextColor={colors.placeholder}
                  autoCapitalize="characters"
                />
              </>
            )}

          </ScrollView>

          <View style={styles.sheetActions}>
            <Pressable accessibilityRole="button" style={[styles.btn, styles.btnCancel, { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border }]} onPress={onClose}>
              <Text style={[styles.btnCancelText, { color: colors.text }]}>{t.common.cancel}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={[styles.btn, styles.btnSave, { backgroundColor: colors.accentFill }]} onPress={handleSaveContact}>
              <Text style={styles.btnSaveText}>{t.common.save}</Text>
            </Pressable>
          </View>
        </View>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#F2F2F7',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    padding: 20,
    maxHeight: '90%',
  },
  sheetDesktop: {
    maxWidth: 600,
    borderRadius: 14,
    alignSelf: 'center',
    marginBottom: 40,
    width: '100%',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(60,60,67,0.3)',
    alignSelf: 'center',
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#000',
    textAlign: 'center',
    marginBottom: 20,
  },

  fieldLabel: { fontSize: 13, fontWeight: '600', color: '#6C6C70', marginTop: 16, marginBottom: 6, letterSpacing: 0.2 },
  required: { color: '#FF3B30' },
  input: {
    borderWidth: 0,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 17,
    color: '#000',
    backgroundColor: '#fff',
    minHeight: 48,
  },

  docToggle: { flexDirection: 'row', alignItems: 'center', marginTop: 20, gap: 12, minHeight: 44 },
  docToggleBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(60,60,67,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  docToggleBoxActive: { backgroundColor: '#0066D6', borderColor: '#0066D6' },
  docToggleLabel: { fontSize: 15, color: '#000' },

  genderRow: { flexDirection: 'row', gap: 10 },
  genderChip: {
    flex: 1, paddingVertical: 11, borderRadius: 10,
    alignItems: 'center', backgroundColor: '#fff',
  },
  genderChipSelected: { backgroundColor: '#0066D6' },
  genderChipText: { fontSize: 15, color: '#333' },
  genderChipTextSelected: { color: '#fff', fontWeight: '600' },
  relationshipChip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  relationshipChipText: { fontSize: 14, textAlign: 'center' },

  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 24 },
  btn: { flex: 1, paddingVertical: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnCancel: { backgroundColor: '#fff' },
  btnSave: { backgroundColor: '#0066D6' },
  btnCancelText: { fontSize: 16, fontWeight: '600', color: '#000' },
  btnSaveText: { fontSize: 16, fontWeight: '600', color: '#fff' },
});
