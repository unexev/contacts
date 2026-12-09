import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ContactPartnership, useContacts } from '../../utils/context';
import { formatDate, MONTH_NAMES_EN, MONTH_NAMES_ES } from '../../utils/contactUtils';
import { toDisplayDate } from '../../utils/dates';
import { useI18n } from '../../utils/i18n';
import { partnershipSummary, validatePartnershipInput } from '../../utils/partnerships';
import { useTheme } from '../../utils/theme';
import AddButtonLabel from './AddButtonLabel';
import { useSharedStyles } from './contactStyles';

interface Props {
  contactId: string;
  initialPartnerships: ContactPartnership[];
  onNavigate: (contactId: string) => void;
}

export default function PartnershipsCard({ contactId, initialPartnerships, onNavigate }: Props) {
  const s = useSharedStyles();
  const { colors } = useTheme();
  const { t, lang } = useI18n();
  const { getPartnerships, addPartnership, updatePartnership, deletePartnership, contacts } = useContacts();

  const [items, setItems] = useState<ContactPartnership[]>(initialPartnerships);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [linkedId, setLinkedId] = useState<string | null>(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');

  const contactName = (id: string | null) => {
    const c = id ? contacts.find(x => x.contact_id === id) : null;
    return c ? `${c.first_name} ${c.surname}`.trim() : '';
  };

  const openModal = (p?: ContactPartnership) => {
    setEditingId(p ? p.id : null);
    setName(p?.partner_name ?? '');
    setLinkedId(p?.partner_contact_id ?? null);
    setStartDate(toDisplayDate(p?.start_date));
    setEndDate(toDisplayDate(p?.end_date));
    setNotes(p?.notes ?? '');
    setPicking(false);
    setSearch('');
    setModalVisible(true);
  };

  const pickContact = (id: string) => {
    setLinkedId(id);
    if (!name.trim()) setName(contactName(id));
    setPicking(false);
    setSearch('');
  };

  const handleSave = async () => {
    const result = validatePartnershipInput({ name, start: startDate, end: endDate });
    if (!result.ok) {
      const message = result.error === 'name' ? t.partnerships.nameRequired
        : result.error === 'date' ? t.partnerships.dateInvalid : t.partnerships.dateOrder;
      Alert.alert(t.common.error, message);
      return;
    }
    const values = { name: result.value.name, partnerContactId: linkedId, start: result.value.start, end: result.value.end, notes: notes.trim() || null };
    const ok = editingId !== null ? await updatePartnership(editingId, values) : await addPartnership(contactId, values);
    if (ok) {
      setItems(await getPartnerships(contactId));
      setModalVisible(false);
    } else {
      Alert.alert(t.common.error, t.partnerships.saveError);
    }
  };

  const handleRemove = (p: ContactPartnership) => {
    Alert.alert(t.partnerships.deleteTitle, t.partnerships.deleteConfirm(p.partner_name), [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete, style: 'destructive', onPress: async () => {
          await deletePartnership(p.id);
          setItems(prev => prev.filter(x => x.id !== p.id));
        },
      },
    ]);
  };

  const monthNames = lang === 'es' ? MONTH_NAMES_ES : MONTH_NAMES_EN;
  const dayLabel = (a: { month: number; day: number }) => lang === 'es' ? `${a.day} de ${monthNames[a.month - 1]}` : `${monthNames[a.month - 1]} ${a.day}`;
  const yearsText = (n: number | null) => n === null ? '' : ` · ${n === 1 ? t.partnerships.yearsOne : t.partnerships.years(n)}`;

  const rangeText = (p: ContactPartnership) => {
    const summary = partnershipSummary(p);
    if (summary.current) {
      return p.start_date
        ? `${t.partnerships.since} ${toDisplayDate(p.start_date)} · ${t.partnerships.current}${yearsText(summary.years)}`
        : t.partnerships.current;
    }
    const range = [toDisplayDate(p.start_date), toDisplayDate(p.end_date)].filter(Boolean).join(' – ');
    return `${range}${yearsText(summary.years)}`;
  };

  const matches = contacts.filter(c =>
    c.contact_id !== contactId &&
    `${c.first_name} ${c.surname}`.toLowerCase().includes(search.trim().toLowerCase())
  ).slice(0, 6);

  return (
    <>
      {items.length === 0 ? (
        <Pressable accessibilityRole="button" style={s.addRow} onPress={() => openModal()}>
          <View style={s.addRowIcon} accessible={false} importantForAccessibility="no-hide-descendants"><Ionicons name="add" size={18} color={colors.accent} /></View>
          <Text style={s.addRowLabel}>{t.partnerships.title}</Text>
        </Pressable>
      ) : (
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Text style={s.cardTitle}>{t.partnerships.title}</Text>
            <Pressable accessibilityRole="button" style={s.addButton} onPress={() => openModal()} accessibilityLabel={t.partnerships.addTitle}>
              <AddButtonLabel />
            </Pressable>
          </View>
          {items.map(p => {
            const summary = partnershipSummary(p);
            return (
              <View key={p.id} style={[styles.row, { borderBottomColor: colors.separator }]}>
                <View style={styles.info}>
                  {p.partner_contact_id ? (
                    <Pressable accessibilityRole="link" onPress={() => onNavigate(p.partner_contact_id as string)} style={styles.nameLink}>
                      <Text style={[styles.name, { color: colors.accent }]}>{p.partner_name}</Text>
                    </Pressable>
                  ) : (
                    <Text style={[styles.name, { color: colors.text }]}>{p.partner_name}</Text>
                  )}
                  <Text style={[styles.meta, { color: colors.textSecondary }]}>{rangeText(p)}</Text>
                  {summary.anniversary ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{t.partnerships.anniversary(dayLabel(summary.anniversary))}</Text> : null}
                  {p.notes ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{p.notes}</Text> : null}
                </View>
                <Pressable accessibilityRole="button" onPress={() => openModal(p)} style={s.iconButton} accessibilityLabel={t.common.edit}>
                  <Ionicons name="pencil" size={16} color={colors.accent} />
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => handleRemove(p)} style={s.removeBtn} accessibilityLabel={t.common.delete}>
                  <Ionicons name="close" size={20} color={colors.destructiveText} />
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={s.modalOverlay}>
            <View style={s.modalContainer} accessibilityViewIsModal={true}>
              <Text style={s.modalTitle}>{editingId !== null ? t.common.edit : t.partnerships.addTitle}</Text>
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={s.fieldLabel}>{t.partnerships.name} <Text style={s.required}>{t.common.required}</Text></Text>
                <TextInput accessibilityLabel={t.partnerships.name}
                  style={s.input} value={name} onChangeText={setName}
                  placeholder={t.partnerships.namePlaceholder} placeholderTextColor={colors.placeholder}
                />

                <Text style={s.fieldLabel}>{t.partnerships.linkedContact}</Text>
                {linkedId ? (
                  <View style={styles.linkedRow}>
                    <Text style={[styles.linkedName, { color: colors.text }]}>{contactName(linkedId) || linkedId}</Text>
                    <Pressable accessibilityRole="button" onPress={() => setLinkedId(null)} style={s.iconButton} accessibilityLabel={t.partnerships.removeLink}>
                      <Ionicons name="close" size={18} color={colors.destructiveText} />
                    </Pressable>
                  </View>
                ) : picking ? (
                  <>
                    <TextInput accessibilityLabel={t.partnerships.searchContact}
                      style={s.input} value={search} onChangeText={setSearch} autoFocus
                      placeholder={t.partnerships.searchContact} placeholderTextColor={colors.placeholder}
                    />
                    {matches.map(c => (
                      <Pressable key={c.contact_id} accessibilityRole="button" style={styles.option} onPress={() => pickContact(c.contact_id)}>
                        <Text style={[styles.optionText, { color: colors.text }]}>{c.first_name} {c.surname}</Text>
                      </Pressable>
                    ))}
                  </>
                ) : (
                  <Pressable accessibilityRole="button" style={styles.option} onPress={() => setPicking(true)}>
                    <Text style={[styles.optionText, { color: colors.accent }]}>{t.partnerships.chooseContact}</Text>
                  </Pressable>
                )}

                <Text style={s.fieldLabel}>{t.partnerships.startDate}</Text>
                <TextInput accessibilityLabel={t.partnerships.startDate}
                  style={s.input} value={startDate} onChangeText={v => formatDate(v, setStartDate)}
                  placeholder={t.contacts.birthdatePlaceholder} placeholderTextColor={colors.placeholder}
                  keyboardType={Platform.OS === 'web' ? 'default' : 'numeric'} maxLength={10}
                />

                <Text style={s.fieldLabel}>{t.partnerships.endDate}</Text>
                <TextInput accessibilityLabel={t.partnerships.endDate}
                  style={s.input} value={endDate} onChangeText={v => formatDate(v, setEndDate)}
                  placeholder={t.contacts.birthdatePlaceholder} placeholderTextColor={colors.placeholder}
                  keyboardType={Platform.OS === 'web' ? 'default' : 'numeric'} maxLength={10}
                />
                <Text style={[styles.hint, { color: colors.textSecondary }]}>{t.partnerships.endHint}</Text>

                <Text style={s.fieldLabel}>{t.partnerships.notes}</Text>
                <TextInput accessibilityLabel={t.partnerships.notes}
                  style={s.input} value={notes} onChangeText={setNotes}
                  placeholderTextColor={colors.placeholder}
                />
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
  row: {
    flexDirection: 'row', alignItems: 'flex-start',
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  info: { flex: 1 },
  name: { fontSize: 16, fontWeight: '500' },
  nameLink: { minHeight: 44, justifyContent: 'center' },
  meta: { fontSize: 13, marginTop: 2 },
  hint: { fontSize: 12, marginTop: 4 },
  linkedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  linkedName: { fontSize: 16, flex: 1 },
  option: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  optionText: { fontSize: 16 },
});
