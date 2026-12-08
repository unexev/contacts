import { useToast } from '../../utils/toast';
import { toDisplayDate } from '../../utils/dates';
import { DEFAULT_DOC_TYPE, DOCUMENT_TYPES, docTypeLabelKey } from '../../utils/docTypes';
import { COUNTRY_CODES, countryName } from '../../utils/countries';
import { ecCedulaProvince, MAX_CARD_NUMBER_LENGTH, validateDocument } from '../../utils/docValidation';
import { Ionicons } from '@expo/vector-icons';
import { copyToClipboard } from '../../utils/clipboard';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Dropdown from '../Dropdown';
import { IdentityCard, useContacts } from '../../utils/context';
import { useI18n } from '../../utils/i18n';
import { DOCS_WITH_DATES, formatDate } from '../../utils/contactUtils';
import { useSharedStyles } from './contactStyles';
import AddButtonLabel from './AddButtonLabel';
import { useTheme } from '../../utils/theme';

interface Props {
  contactId: string;
  initialCards: IdentityCard[];
}

export default function DocumentsCard({ contactId, initialCards }: Props) {
  const s = useSharedStyles();
  const { colors } = useTheme();
  const { t } = useI18n();
  const showToast = useToast();
  const { getIdentityCards, addIdentityCard, updateIdentityCard, deleteIdentityCard } = useContacts();

  const [cards, setCards] = useState<IdentityCard[]>(initialCards);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [docType, setDocType] = useState<string>(DEFAULT_DOC_TYPE);
  const [cardNumber, setCardNumber] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [countryCode, setCountryCode] = useState<string | null>(null);
  // Errors show after the number field loses focus or a save is attempted, not while typing.
  const [showErrors, setShowErrors] = useState(false);

  const validation = validateDocument(countryCode, docType, cardNumber);
  const province = ecCedulaProvince(countryCode, docType, cardNumber);

  const openAddModal = () => {
    setEditingId(null);
    setDocType(DEFAULT_DOC_TYPE);
    setCardNumber('');
    setIssueDate('');
    setExpiryDate('');
    setCountryCode(null);
    setShowErrors(false);
    setModalVisible(true);
  };

  const openEditModal = (doc: IdentityCard) => {
    setEditingId(doc.id);
    setDocType(doc.doc_type);
    setCardNumber(doc.card_number);
    setIssueDate(toDisplayDate(doc.issue_date));
    setExpiryDate(toDisplayDate(doc.expiry_date));
    setCountryCode(doc.country_code || null);
    setShowErrors(false);
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!cardNumber.trim()) {
      Alert.alert(t.common.error, t.documents.numberRequired);
      return;
    }
    if (!validation.valid) {
      setShowErrors(true);
      return;
    }
    const ok = editingId !== null
      ? await updateIdentityCard(editingId, docType, cardNumber.trim(), issueDate.trim() || undefined, expiryDate.trim() || undefined, countryCode)
      : await addIdentityCard(contactId, docType, cardNumber.trim(), issueDate.trim() || undefined, expiryDate.trim() || undefined, countryCode);
    if (ok) {
      setCards(await getIdentityCards(contactId));
      setModalVisible(false);
    } else {
      Alert.alert(t.common.error, t.documents.saveError);
    }
  };

  const handleRemove = (doc: IdentityCard) => {
    Alert.alert(
      t.documents.deleteTitle,
      t.documents.deleteConfirm((t.contactList as any)[docTypeLabelKey(doc.doc_type)], doc.card_number),
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.common.delete, style: 'destructive', onPress: async () => {
            await deleteIdentityCard(doc.id);
            setCards(prev => prev.filter(d => d.id !== doc.id));
          },
        },
      ]
    );
  };

  return (
    <>
      {cards.length === 0 ? (
        <Pressable accessibilityRole="button" style={s.addRow} onPress={openAddModal}>
          <View style={s.addRowIcon} accessible={false} importantForAccessibility="no-hide-descendants"><Ionicons name="add" size={18} color={colors.accent} /></View>
          <Text style={s.addRowLabel}>{t.documents.title}</Text>
        </Pressable>
      ) : (
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Text style={s.cardTitle}>{t.documents.title}</Text>
            <Pressable accessibilityRole="button" style={s.addButton} onPress={openAddModal} accessibilityLabel={t.documents.addTitle}>
              <AddButtonLabel />
            </Pressable>
          </View>
          {cards.map(doc => (
            <View key={doc.id} style={[styles.docRow, { borderBottomColor: colors.separator }, { borderBottomColor: colors.separator }]}>
              <View style={styles.docInfo}>
                <Text style={[styles.docType, { color: colors.textSecondary }]}>{(t.contactList as any)[docTypeLabelKey(doc.doc_type)]}</Text>
                {doc.country_code ? <Text style={[styles.docDate, { color: colors.textSecondary }]}>{countryName(doc.country_code, t.countries)}</Text> : null}
                <Text style={[styles.docNumber, { color: colors.text }, { color: colors.text }]}>
                  {doc.doc_type === 'drivers_license' ? `${t.documents.licenseType}: ` : ''}{doc.card_number}
                </Text>
                {ecCedulaProvince(doc.country_code, doc.doc_type, doc.card_number) ? (
                  <Text style={[styles.docDate, { color: colors.textSecondary }]}>{t.documents.province}: {ecCedulaProvince(doc.country_code, doc.doc_type, doc.card_number)}</Text>
                ) : null}
                {doc.issue_date ? <Text style={[styles.docDate, { color: colors.textSecondary }, { color: colors.textSecondary }]}>{t.documents.issuedLabel} {toDisplayDate(doc.issue_date)}</Text> : null}
                {doc.expiry_date ? <Text style={[styles.docDate, { color: colors.textSecondary }, { color: colors.textSecondary }]}>{t.documents.expiryLabel} {toDisplayDate(doc.expiry_date)}</Text> : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={t.contactInfo.phoneActions.copyToClipboard}
                style={s.iconButton}
                onPress={async () => {
                  await copyToClipboard(doc.card_number);
                  showToast(t.contactInfo.phoneActions.copied);
                }}
              >
                <Ionicons name="copy-outline" size={17} color={colors.accent} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => openEditModal(doc)} style={s.iconButton} accessibilityLabel={t.common.edit}>
                <Ionicons name="pencil" size={16} color={colors.accent} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => handleRemove(doc)} style={s.removeBtn} accessibilityLabel={t.common.delete}>
                <Ionicons name="close" size={20} color={colors.destructiveText} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={s.modalOverlay}>
            <View style={s.modalContainer} accessibilityViewIsModal={true}>
              <Text style={s.modalTitle}>{editingId !== null ? t.common.edit : t.documents.addTitle}</Text>
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={s.fieldLabel}>{t.documents.docType}</Text>
              <Dropdown
                options={DOCUMENT_TYPES.map(d => ({ label: (t.contactList as any)[d.labelKey], value: d.value }))}
                value={docType}
                onSelect={v => v && setDocType(v)}
              />

              <Text style={s.fieldLabel}>{t.documents.country}</Text>
              <Dropdown
                options={COUNTRY_CODES.map(code => ({ label: t.countries[code], value: code }))}
                value={countryCode}
                onSelect={setCountryCode}
                allowNull
                nullLabel={t.documents.countryNone}
              />

              <Text style={s.fieldLabel}>{docType === 'drivers_license' ? t.documents.licenseType : t.documents.number} <Text style={s.required}>{t.common.required}</Text></Text>
              <TextInput accessibilityLabel={docType === 'drivers_license' ? t.documents.licenseType : t.documents.number}
                style={s.input} value={cardNumber} onChangeText={setCardNumber}
                onBlur={() => setShowErrors(true)}
                maxLength={MAX_CARD_NUMBER_LENGTH}
                placeholder={docType === 'drivers_license' ? t.documents.licenseType : t.documents.number} placeholderTextColor={colors.placeholder}
                autoCapitalize="characters"
              />
              {showErrors && cardNumber.trim() !== '' && !validation.valid && (
                <Text style={[styles.docMessage, { color: colors.destructiveText }]} accessibilityRole="alert">{t.documents[validation.error]}</Text>
              )}
              {province && (
                <Text style={[styles.docMessage, { color: colors.textSecondary }]}>{t.documents.province}: {province}</Text>
              )}

              {DOCS_WITH_DATES.includes(docType) && (
                <>
                  <Text style={s.fieldLabel}>{t.documents.issueDate}</Text>
                  <TextInput accessibilityLabel={t.documents.issueDate}
                    style={s.input} value={issueDate}
                    onChangeText={v => formatDate(v, setIssueDate)}
                    placeholder={t.contacts.birthdatePlaceholder} placeholderTextColor={colors.placeholder}
                    keyboardType="numeric" maxLength={10}
                  />
                  <Text style={s.fieldLabel}>{t.documents.expiryDate}</Text>
                  <TextInput accessibilityLabel={t.documents.expiryDate}
                    style={s.input} value={expiryDate}
                    onChangeText={v => formatDate(v, setExpiryDate)}
                    placeholder={t.contacts.birthdatePlaceholder} placeholderTextColor={colors.placeholder}
                    keyboardType="numeric" maxLength={10}
                  />
                </>
              )}
            </ScrollView>

              <View style={s.modalActions}>
                <Pressable accessibilityRole="button" style={s.btnCancel} onPress={() => setModalVisible(false)}>
                  <Text style={s.btnCancelText}>{t.common.cancel}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={s.btnSave} onPress={handleSave}>
                  <Text style={s.btnSaveText}>{t.common.save}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  docRow: {
    flexDirection: 'row', alignItems: 'flex-start',
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#eee',
  },
  docInfo: { flex: 1 },
  docType: { fontSize: 12, color: '#6C6C70', fontWeight: '600', textTransform: 'uppercase', marginBottom: 2 },
  docNumber: { fontSize: 16, color: '#000', fontWeight: '500' },
  docDate: { fontSize: 13, color: '#555', marginTop: 2 },
  docMessage: { fontSize: 13, marginTop: 4 },
  editBtn: { paddingHorizontal: 8, paddingVertical: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  editBtnText: { fontSize: 14, color: '#0066D6' },
});
