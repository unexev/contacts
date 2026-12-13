import { useToast } from '../../utils/toast';
import { DEFAULT_PHONE_LABEL, normalizePhoneLabel, PHONE_LABELS, phoneLabelText } from '../../utils/phoneLabels';
import CheckboxRow from './CheckboxRow';
import { Ionicons } from '@expo/vector-icons';
import { copyToClipboard } from '../../utils/clipboard';
import React, { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ContactEmail, ContactPhone, useContacts } from '../../utils/context';
import { useI18n } from '../../utils/i18n';
import { useSharedStyles } from './contactStyles';
import AddButtonLabel from './AddButtonLabel';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../utils/theme';
import { isValidEmail, isValidPhone } from '../../utils/contactValidation';
import { installedWhatsApps, openWhatsAppIn, type WhatsAppApp } from '../../utils/whatsapp';
import { telHref, whatsappNumber } from '../../utils/phoneLinks';

function normalizePhone(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

type PhoneActionItem = {
  key: string;
  label: string;
  color: string;
  url: string;
  /** Android: the WhatsApp app that must receive the link. */
  whatsapp?: WhatsAppApp;
};

// Schemes in fixed order: [whatsapp, whatsappBusiness, telegram, signal]
const _MSG_SCHEMES = ['whatsapp://', 'whatsappbusiness://', 'tg://', 'sgnl://'];
// canOpenURL results are stable for the app session — cache once, reuse forever
let _appChecksCache: Promise<boolean[]> | null = null;
function getAppChecks(): Promise<boolean[]> {
  if (!_appChecksCache) {
    _appChecksCache = Promise.all(
      _MSG_SCHEMES.map(scheme => Linking.canOpenURL(scheme).catch(() => false))
    );
  }
  return _appChecksCache;
}

async function resolvePhoneActions(phone: string, labels: { callPhone: string; sendSms: string; whatsapp: string; whatsappBusiness: string; telegram: string; signal: string }): Promise<PhoneActionItem[]> {
  const normalized = normalizePhone(phone);
  // International digits (adds the default country code to local numbers); empty when unusable.
  const digitsOnly = whatsappNumber(phone);

  const actions: PhoneActionItem[] = [];
  const call = telHref(phone);
  if (call) actions.push({ key: 'call', label: labels.callPhone, color: '#007AFF', url: call });
  actions.push({ key: 'sms', label: labels.sendSms, color: '#34C759', url: `sms:${normalized}` });
  if (!digitsOnly) return actions;

  const messagingApps = [
    {
      key: 'whatsapp',
      label: labels.whatsapp,
      color: '#25D366',
      url: `whatsapp://send?phone=${digitsOnly}`,
      webUrl: `https://wa.me/${digitsOnly}`,
    },
    {
      key: 'whatsappBusiness',
      label: labels.whatsappBusiness,
      color: '#25D366',
      url: `whatsappbusiness://send?phone=${digitsOnly}`,
      webUrl: null,
    },
    {
      key: 'telegram',
      label: labels.telegram,
      color: '#0088CC',
      url: `https://t.me/+${digitsOnly}`,
      webUrl: `https://t.me/+${digitsOnly}`,
    },
    {
      key: 'signal',
      label: labels.signal,
      color: '#3A76F0',
      url: `sgnl://send?address=${normalized}`,
      webUrl: null,
    },
  ];

  if (Platform.OS === 'web') {
    for (const app of messagingApps) {
      if (app.webUrl) {
        actions.push({ key: app.key, label: app.label, color: app.color, url: app.webUrl });
      }
    }
  } else {
    const checks = await getAppChecks();
    const whatsapps = await installedWhatsApps();
    messagingApps.forEach((app, i) => {
      if (Platform.OS === 'android' && (app.key === 'whatsapp' || app.key === 'whatsappBusiness')) {
        if (whatsapps.includes(app.key)) {
          actions.push({ key: app.key, label: app.label, color: app.color, url: `https://wa.me/${digitsOnly}`, whatsapp: app.key });
        }
      } else if (checks[i]) {
        actions.push({ key: app.key, label: app.label, color: app.color, url: app.url });
      }
    });
    // Neither app detected: still offer the web link.
    if (Platform.OS === 'android' && whatsapps.length === 0) {
      actions.push({ key: 'whatsapp', label: labels.whatsapp, color: '#25D366', url: `https://wa.me/${digitsOnly}` });
    }
  }

  return actions;
}

interface Props {
  contactId: string;
  initialPhones: ContactPhone[];
  initialEmails: ContactEmail[];
  /** Which half to render: each folds on its own when the contact has none. */
  part: 'phones' | 'emails';
}

export default function ContactInfoCard({ contactId, initialPhones, initialEmails, part }: Props) {
  const s = useSharedStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const showToast = useToast();
  const { getContactPhones, addContactPhone, updateContactPhone, removeContactPhone, getContactEmails, addContactEmail, updateContactEmail, removeContactEmail } = useContacts();

  const [phones, setPhones] = useState<ContactPhone[]>(initialPhones);
  const [emails, setEmails] = useState<ContactEmail[]>(initialEmails);

  const [actionsSheet, setActionsSheet] = useState<{ phone: string; actions: PhoneActionItem[] } | null>(null);

  const openPhoneActions = useCallback(async (phone: string) => {
    const actions = await resolvePhoneActions(phone, t.contactInfo.phoneActions);
    setActionsSheet({ phone, actions });
  }, [t.contactInfo.phoneActions]);

  const [phoneModal, setPhoneModal] = useState(false);
  const [emailModal, setEmailModal] = useState(false);
  const [editingPhoneId, setEditingPhoneId] = useState<number | null>(null);
  const [editingEmailId, setEditingEmailId] = useState<number | null>(null);
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneLabelInput, setPhoneLabelInput] = useState('');
  const [phoneActive, setPhoneActive] = useState(true);
  const [emailInput, setEmailInput] = useState('');
  const [emailLabelInput, setEmailLabelInput] = useState('');

  // The fixed options, plus a label typed before the menu existed so it is not lost on edit.
  const phoneLabelOptions = [
    ...PHONE_LABELS.map(o => ({ value: o.value as string, text: t.contactInfo[o.labelKey] })),
    ...(phoneLabelInput && !PHONE_LABELS.some(o => o.value === phoneLabelInput) ? [{ value: phoneLabelInput, text: phoneLabelInput }] : []),
  ];

  const openAddPhoneModal = () => {
    setEditingPhoneId(null);
    setPhoneInput('');
    setPhoneLabelInput(DEFAULT_PHONE_LABEL);
    setPhoneActive(true);
    setPhoneModal(true);
  };

  const openEditPhoneModal = (p: ContactPhone) => {
    setEditingPhoneId(p.id);
    setPhoneInput(p.phone);
    setPhoneLabelInput(normalizePhoneLabel(p.label));
    setPhoneActive(p.is_active !== 0);
    setPhoneModal(true);
  };

  const openAddEmailModal = () => {
    setEditingEmailId(null);
    setEmailInput('');
    setEmailLabelInput('');
    setEmailModal(true);
  };

  const openEditEmailModal = (e: ContactEmail) => {
    setEditingEmailId(e.id);
    setEmailInput(e.email);
    setEmailLabelInput(e.label ?? '');
    setEmailModal(true);
  };

  const handleSavePhone = async () => {
    if (!phoneInput.trim()) {
      Alert.alert(t.common.error, t.contactInfo.phoneRequired);
      return;
    }
    if (!isValidPhone(phoneInput)) {
      Alert.alert(t.common.error, t.contactInfo.phoneInvalid);
      return;
    }
    const ok = editingPhoneId !== null
      ? await updateContactPhone(editingPhoneId, phoneInput.trim(), phoneLabelInput.trim() || undefined, phoneActive)
      : await addContactPhone(contactId, phoneInput.trim(), phoneLabelInput.trim() || undefined, phoneActive);
    if (ok) {
      setPhones(await getContactPhones(contactId));
      setPhoneModal(false);
    }
  };

  const handleSaveEmail = async () => {
    if (!emailInput.trim()) {
      Alert.alert(t.common.error, t.contactInfo.emailRequired);
      return;
    }
    if (!isValidEmail(emailInput)) {
      Alert.alert(t.common.error, t.contactInfo.emailInvalid);
      return;
    }
    const ok = editingEmailId !== null
      ? await updateContactEmail(editingEmailId, emailInput.trim(), emailLabelInput.trim() || undefined)
      : await addContactEmail(contactId, emailInput.trim(), emailLabelInput.trim() || undefined);
    if (ok) {
      setEmails(await getContactEmails(contactId));
      setEmailModal(false);
    }
  };

  const handleRemovePhone = (p: ContactPhone) => {
    Alert.alert(t.contactInfo.deletePhone, t.contactInfo.deletePhoneConfirm(p.phone), [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete, style: 'destructive', onPress: async () => {
          await removeContactPhone(p.id);
          setPhones(prev => prev.filter(x => x.id !== p.id));
        },
      },
    ]);
  };

  const handleRemoveEmail = (e: ContactEmail) => {
    Alert.alert(t.contactInfo.deleteEmail, t.contactInfo.deleteEmailConfirm(e.email), [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete, style: 'destructive', onPress: async () => {
          await removeContactEmail(e.id);
          setEmails(prev => prev.filter(x => x.id !== e.id));
        },
      },
    ]);
  };

  return (
    <>
      {part === 'phones' && (
      <View style={s.card}>
        {/* Teléfonos */}
        <View style={s.cardHeader}>
          <Text style={s.cardTitle}>{t.contactInfo.phones}</Text>
          {phones.length > 0 && (
            <Pressable accessibilityRole="button" style={s.addButton} onPress={openAddPhoneModal} accessibilityLabel={t.contactInfo.addPhone}>
              <AddButtonLabel />
            </Pressable>
          )}
        </View>

        {phones.length === 0 ? (
          <Pressable accessibilityRole="button" style={s.addRowInline} onPress={openAddPhoneModal}>
            <View style={s.addRowIcon} accessible={false} importantForAccessibility="no-hide-descendants"><Ionicons name="add" size={18} color={colors.accent} /></View>
            <Text style={s.addRowLabel}>{t.contactInfo.addPhone}</Text>
          </Pressable>
        ) : (
          phones.map(p => (
            <View key={p.id} style={[styles.row, { borderBottomColor: colors.separator }, { borderBottomColor: colors.separator }]}>
              <Pressable accessibilityRole="button" style={styles.info} onPress={() => openPhoneActions(p.phone)}>
                {p.label || p.is_active === 0 ? (
                  <Text style={[styles.label, { color: colors.textSecondary }]}>
                    {[p.label ? phoneLabelText(p.label, t.contactInfo) : '', p.is_active === 0 ? t.contactInfo.phoneNotInUse : ''].filter(Boolean).join(' · ')}
                  </Text>
                ) : null}
                <Text style={[styles.phoneValue, { color: colors.accent }, p.is_active === 0 && styles.inactivePhone]}>{p.phone}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => openEditPhoneModal(p)} style={s.iconButton} accessibilityLabel={t.common.edit}>
                <Ionicons name="pencil" size={16} color={colors.accent} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => handleRemovePhone(p)} style={s.removeBtn} accessibilityLabel={t.common.delete}>
                <Ionicons name="close" size={20} color={colors.destructiveText} />
              </Pressable>
            </View>
          ))
        )}

        {/* Separador */}
      </View>
      )}

      {part === 'emails' && (
      <View style={s.card}>

        {/* Correos */}
        <View style={s.cardHeader}>
          <Text style={s.cardTitle}>{t.contactInfo.emails}</Text>
          {emails.length > 0 && (
            <Pressable accessibilityRole="button" style={s.addButton} onPress={openAddEmailModal} accessibilityLabel={t.contactInfo.addEmail}>
              <AddButtonLabel />
            </Pressable>
          )}
        </View>

        {emails.length === 0 ? (
          <Pressable accessibilityRole="button" style={s.addRowInline} onPress={openAddEmailModal}>
            <View style={s.addRowIcon} accessible={false} importantForAccessibility="no-hide-descendants"><Ionicons name="add" size={18} color={colors.accent} /></View>
            <Text style={s.addRowLabel}>{t.contactInfo.addEmail}</Text>
          </Pressable>
        ) : (
          emails.map(e => (
            <View key={e.id} style={[styles.row, { borderBottomColor: colors.separator }, { borderBottomColor: colors.separator }]}>
              <Pressable accessibilityRole="button" style={styles.info} onPress={() => Linking.openURL(`mailto:${e.email}`)}>
                {e.label ? <Text style={[styles.label, { color: colors.textSecondary }]}>{e.label}</Text> : null}
                <Text style={[styles.value, { color: colors.text }]}>{e.email}</Text>
              </Pressable>
              <Pressable accessibilityRole="button"
                style={s.iconButton}
                accessibilityLabel={t.common.copyEmail}
                onPress={async () => {
                  await copyToClipboard(e.email);
                  showToast(t.contactInfo.phoneActions.copied);
                }}
              >
                <Ionicons name="copy-outline" size={17} color={colors.accent} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => openEditEmailModal(e)} style={s.iconButton} accessibilityLabel={t.common.edit}>
                <Ionicons name="pencil" size={16} color={colors.accent} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => handleRemoveEmail(e)} style={s.removeBtn} accessibilityLabel={t.common.delete}>
                <Ionicons name="close" size={20} color={colors.destructiveText} />
              </Pressable>
            </View>
          ))
        )}
      </View>
      )}

      {/* Phone actions sheet */}
      {part === 'phones' && (
      <Modal visible={!!actionsSheet} animationType="slide" transparent onRequestClose={() => setActionsSheet(null)}>
        <Pressable accessible={false} style={s.modalOverlay} onPress={() => setActionsSheet(null)}>
          <Pressable accessible={false} style={[styles.actionsContainer, { backgroundColor: colors.bg, paddingBottom: 8 + insets.bottom }]}>
            <Text style={[styles.actionsTitle, { borderBottomColor: colors.separator }, { color: colors.textSecondary }]}>{actionsSheet?.phone}</Text>
            {actionsSheet?.actions.map((action) => (
              <Pressable
                key={action.key}
                style={[styles.actionRow, { backgroundColor: colors.surface }, styles.actionRowBorder, { borderBottomColor: colors.separator }]}
                accessibilityRole="button"
                onPress={() => {
                  setActionsSheet(null);
                  (action.whatsapp ? openWhatsAppIn(action.whatsapp, action.url) : Linking.openURL(action.url)).catch(() =>
                    Alert.alert(t.common.error, action.label)
                  );
                }}
              >
                <View style={styles.actionContent}>
                  <View style={[styles.actionDot, { backgroundColor: action.color }]} />
                  <Text style={[styles.actionLabel, { color: colors.text }]}>{action.label}</Text>
                </View>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              style={[styles.actionRow, { backgroundColor: colors.surface }]}
              onPress={async () => {
                await copyToClipboard(actionsSheet?.phone ?? '');
                setActionsSheet(null);
                showToast(t.contactInfo.phoneActions.copied);
              }}
            >
              <Text style={[styles.actionLabel, { color: colors.text }]}>{t.contactInfo.phoneActions.copyToClipboard}</Text>
            </Pressable>
            <View style={[styles.actionsDivider, { backgroundColor: colors.bg }]} />
            <Pressable accessibilityRole="button" style={[styles.actionRow, { backgroundColor: colors.surface }]} onPress={() => setActionsSheet(null)}>
              <Text style={[styles.actionCancel, { color: colors.accent }]}>{t.common.cancel}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
      )}

      {/* Modal teléfono */}
      {part === 'phones' && (
      <Modal visible={phoneModal} animationType="slide" transparent onRequestClose={() => setPhoneModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={s.modalOverlay}>
          <View style={s.modalContainer} accessibilityViewIsModal={true}>
            <Text style={s.modalTitle}>{editingPhoneId !== null ? t.common.edit : t.contactInfo.addPhone}</Text>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={s.fieldLabel}>{t.contacts.phone} <Text style={s.required}>{t.common.required}</Text></Text>
              <TextInput accessibilityLabel={t.contacts.phonePlaceholder}
                style={s.input} value={phoneInput} onChangeText={setPhoneInput}
                placeholder={t.contacts.phonePlaceholder} placeholderTextColor={colors.placeholder}
                keyboardType="phone-pad" autoFocus
              />
              <Text style={[styles.phoneHint, { color: colors.textSecondary }]}>{t.contactInfo.phoneHint}</Text>
              <Text style={s.fieldLabel}>{t.contactInfo.phoneLabel}</Text>
              <View style={styles.labelRow} accessibilityRole="radiogroup">
                {phoneLabelOptions.map(opt => {
                  const selected = phoneLabelInput === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => setPhoneLabelInput(selected ? '' : opt.value)}
                      style={[styles.labelChip, { borderColor: selected ? colors.accentFill : colors.border, backgroundColor: selected ? colors.accentFill : colors.surface2 }]}
                    >
                      <Text style={[styles.labelChipText, { color: selected ? colors.surface : colors.text }]}>{opt.text}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <CheckboxRow label={t.contactInfo.phoneInUse} value={phoneActive} onChange={setPhoneActive} />
            </ScrollView>
            <View style={s.modalActions}>
              <Pressable accessibilityRole="button" style={s.btnCancel} onPress={() => setPhoneModal(false)}>
                <Text style={s.btnCancelText}>{t.common.cancel}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={s.btnSave} onPress={handleSavePhone}>
                <Text style={s.btnSaveText}>{t.common.save}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
      </Modal>
      )}

      {/* Modal correo */}
      {part === 'emails' && (
      <Modal visible={emailModal} animationType="slide" transparent onRequestClose={() => setEmailModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={s.modalOverlay}>
          <View style={s.modalContainer} accessibilityViewIsModal={true}>
            <Text style={s.modalTitle}>{editingEmailId !== null ? t.common.edit : t.contactInfo.addEmail}</Text>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={s.fieldLabel}>{t.contacts.email} <Text style={s.required}>{t.common.required}</Text></Text>
              <TextInput accessibilityLabel={t.contacts.emailPlaceholder}
                style={s.input} value={emailInput} onChangeText={setEmailInput}
                placeholder={t.contacts.emailPlaceholder} placeholderTextColor={colors.placeholder}
                keyboardType="email-address" autoCapitalize="none" autoFocus
              />
              <Text style={s.fieldLabel}>{t.contactInfo.emailLabel}</Text>
              <TextInput accessibilityLabel={t.common.placeholderPersonal}
                style={s.input} value={emailLabelInput} onChangeText={setEmailLabelInput}
                placeholder={t.common.placeholderPersonal} placeholderTextColor={colors.placeholder}
              />
            </ScrollView>
            <View style={s.modalActions}>
              <Pressable accessibilityRole="button" style={s.btnCancel} onPress={() => setEmailModal(false)}>
                <Text style={s.btnCancelText}>{t.common.cancel}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={s.btnSave} onPress={handleSaveEmail}>
                <Text style={s.btnSaveText}>{t.common.save}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
      </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#eee',
  },
  info: { flex: 1 },
  label: { fontSize: 12, color: '#6C6C70', marginBottom: 2 },
  phoneValue: { fontSize: 17, color: '#0066D6', fontWeight: '500' },
  inactivePhone: { textDecorationLine: 'line-through', opacity: 0.7 },
  labelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  labelChip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, justifyContent: 'center' },
  labelChipText: { fontSize: 15, fontWeight: '500' },
  value: { fontSize: 16, color: '#000' },
  callBtn: {
    paddingHorizontal: 10, paddingVertical: 7,
    backgroundColor: '#E5F0FF', borderRadius: 8, marginRight: 6,
    minHeight: 48, alignItems: 'center', justifyContent: 'center',
  },
  callBtnText: { fontSize: 12, color: '#0066D6', fontWeight: '600' },
  editBtn: { paddingHorizontal: 8, paddingVertical: 8, marginRight: 2, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  editBtnText: { fontSize: 14, color: '#0066D6' },
  sectionDivider: { height: 1, backgroundColor: '#E5E5EA', marginVertical: 12 },
  actionsContainer: {
    backgroundColor: '#F2F2F7',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    paddingBottom: 8,
    overflow: 'hidden',
    maxWidth: 480,
    alignSelf: 'center' as const,
    width: '100%',
  },
  actionsTitle: {
    fontSize: 13,
    color: '#6C6C70',
    textAlign: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#C6C6C8',
  },
  actionRow: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  actionRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#C6C6C8',
  },
  actionLabel: { fontSize: 17 },
  actionContent: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actionDot: { width: 10, height: 10, borderRadius: 5 },
  actionsDivider: { height: 8, backgroundColor: '#F2F2F7' },
  actionCancel: { fontSize: 17, fontWeight: '600', color: '#0066D6' },
  phoneHint: { fontSize: 12, color: '#6C6C70', marginTop: 4, marginBottom: 12, lineHeight: 16 },
});
