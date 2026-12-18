import ContactDetailSkeleton from '../ContactDetailSkeleton';
import { Ionicons } from '@expo/vector-icons';
import { Link, Stack, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import BottomTabBar from '../BottomTabBar';
import BankAccountCard from './BankAccountCard';
import ContactInfoCard from './ContactInfoCard';
import DetailInfoRow from './DetailInfoRow';
import { useSharedStyles } from './contactStyles';
import LocationsCard from './LocationsCard';
import NationalitiesCard from './NationalitiesCard';
import PartnershipsCard from './PartnershipsCard';
import MoreDetails from './MoreDetails';
import KeywordsCard from './KeywordsCard';
import DocumentsCard from './DocumentsCard';
import EditContactModal from './EditContactModal';
import NotesCard from './NotesCard';
import OrganizationsCard from './OrganizationsCard';
import RelationshipsCard from './RelationshipsCard';
import UrlsCard from './UrlsCard';
import ContactPhoto, { PhotoHeaderButton, useContactPhoto } from './ContactPhoto';
import { useAuth } from '../../utils/authContext';
import { ContactBankAccount, ContactEmail, ContactKeyword, ContactLocation, ContactNationality, ContactNote, ContactOrganization, ContactPartnership, ContactPhone, ContactUrl, IdentityCard, Relationship, useContacts } from '../../utils/context';
import { useI18n } from '../../utils/i18n';
import { listLabel } from '../../utils/listLabels';
import { useResponsive } from '../../utils/responsive';
import { calcularEdad, ContactDetail, displayName, EXCLUDED_FIELDS, formatBirthdate, getZodiacKey, getZodiacSymbol } from '../../utils/contactUtils';
import { useTheme } from '../../utils/theme';

interface Props {
  contactId: string;
  /** Rendered inside the desktop split view: no navigator header, and navigation stays in the pane. */
  embedded?: boolean;
  onSelect?: (contactId: string) => void;
  onDeleted?: () => void;
  /** The contact's own fields changed, so a list showing them should reload. */
  onChanged?: () => void;
}

/** Remount with a new key when contactId changes: the cards keep their own copy of the initial data. */
export default function ContactDetailView({ contactId, embedded = false, onSelect, onDeleted, onChanged }: Props) {
  const router = useRouter();
  const openContact = (cid: string) => (onSelect ? onSelect(cid) : router.push(`/contact/${cid}`));
  const { t, lang } = useI18n();
  const { isDesktop, isTablet, isCompact, r } = useResponsive();
  const { colors } = useTheme();
  const shared = useSharedStyles();
  const { apiSession } = useAuth();
  const { getContact, getIdentityCards, getRelationships, getContactOrganizations, getContactPhones, getContactEmails, getContactKeywords, getBankAccounts, getLocations, getNationalities, getPartnerships, getContactNotes, getContactUrls, getMaritalStatuses, deleteContact } = useContacts();

  const [contact, setContact] = useState<ContactDetail | null>(null);
  const [identityCards, setIdentityCards] = useState<IdentityCard[]>([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [organizations, setOrganizations] = useState<ContactOrganization[]>([]);
  const [phones, setPhones] = useState<ContactPhone[]>([]);
  const [emails, setEmails] = useState<ContactEmail[]>([]);
  const [keywords, setKeywords] = useState<ContactKeyword[]>([]);
  const [bankAccounts, setBankAccounts] = useState<ContactBankAccount[]>([]);
  const [locations, setLocations] = useState<ContactLocation[]>([]);
  const [nationalities, setNationalities] = useState<ContactNationality[]>([]);
  const [partnerships, setPartnerships] = useState<ContactPartnership[]>([]);
  const [notes, setNotes] = useState<ContactNote[]>([]);
  const [contactUrls, setContactUrls] = useState<ContactUrl[]>([]);
  const [maritalLabels, setMaritalLabels] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editVisible, setEditVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [collapsedKeys, setCollapsedKeys] = useState<string[]>([]);
  const photo = useContactPhoto({ contactId: contactId ?? '', firstName: contact?.first_name ?? '', surname: contact?.surname ?? '', enabled: apiSession && !!contactId });

  const handleDelete = () => {
    const doDelete = async () => {
      if (!contactId || deleting) return;
      try {
        setDeleting(true);
        const ok = await deleteContact(contactId);
        if (ok) { if (onDeleted) onDeleted(); else router.replace('/'); }
        else Alert.alert(t.common.error, t.common.deleteError);
      } catch (e) {
        console.error(e);
        Alert.alert(t.common.error, e instanceof Error ? e.message : String(e));
      } finally {
        setDeleting(false);
      }
    };
    const name = `${contact?.first_name ?? ''} ${contact?.surname ?? ''}`.trim();
    if (Platform.OS === 'web') {
      if (confirm(t.contact.deleteConfirm(name))) doDelete();
    } else {
      Alert.alert(
        t.common.deleteTitle,
        t.contact.deleteConfirm(name),
        [{ text: t.common.deleteCancel, style: 'cancel' }, { text: t.common.deleteAction, style: 'destructive', onPress: doDelete }]
      );
    }
  };

  useEffect(() => {
    if (contactId) loadAll();
  }, [contactId]);

  // Sequential loads to avoid concurrent SQLite statements on the same connection
  const loadAll = async () => {
    try {
      if (!contactId) return;
      const data = await getContact(contactId);
      if (!data) { setError(t.detail.notFound); return; }
      setContact(data as ContactDetail);
      const cards = await getIdentityCards(contactId);
      setIdentityCards(cards);
      const rels = await getRelationships(contactId);
      setRelationships(rels);
      const orgs = await getContactOrganizations(contactId);
      setOrganizations(orgs);
      const phs = await getContactPhones(contactId);
      setPhones(phs);
      const ems = await getContactEmails(contactId);
      setEmails(ems);
      const kws = await getContactKeywords(contactId);
      setKeywords(kws);
      const banks = await getBankAccounts(contactId);
      setBankAccounts(banks);
      const locs = await getLocations(contactId);
      setLocations(locs);
      const nats = await getNationalities(contactId);
      setNationalities(nats);
      const parts = await getPartnerships(contactId);
      setPartnerships(parts);
      const nts = await getContactNotes(contactId);
      setNotes(nts);
      const urls = await getContactUrls(contactId);
      setContactUrls(urls);
      setCollapsedKeys([
        ['phones', phs], ['emails', ems], ['notes', nts], ['documents', cards], ['relationships', rels], ['partnerships', parts], ['organizations', orgs], ['keywords', kws],
        ['nationalities', nats], ['locations', locs], ['bank', banks], ['urls', urls],
      ].filter(([, list]) => (list as unknown[]).length === 0).map(([k]) => k as string));
      const statuses = await getMaritalStatuses();
      setMaritalLabels(Object.fromEntries(statuses.map(ms => [ms.status_id, ms.marital_status])));
    } catch {
      setError(t.detail.loadError);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <ContactDetailSkeleton />;
  }

  if (error || !contact) {
    return (
      <View style={styles.center}>
        <Text style={[styles.errorText, { color: colors.destructiveText }]}>{error || t.detail.notFound}</Text>
        <Link href="../" style={[styles.backLink, { color: colors.accent }]}>{t.detail.back}</Link>
      </View>
    );
  }

  const detailFields = Object.entries(contact).filter(
    ([key, value]) => !EXCLUDED_FIELDS.includes(key) && value !== null && value !== undefined
  );
  const primaryDetailRows = [
    {
      key: 'firstName',
      label: t.detail.firstNameLabel,
      value: [contact.first_name, contact.middle_name].filter(Boolean).join(' '),
    },
    {
      key: 'surname',
      label: t.detail.surnameLabel,
      value: contact.surname,
    },
    contact.birthdate ? {
      key: 'birthdate',
      label: t.detail.dobLabel,
      value: formatBirthdate(contact.birthdate, lang),
      helperText: calcularEdad(contact.birthdate, t.age),
    } : null,
    contact.gender ? {
      key: 'gender',
      label: t.detail.genderLabel,
      value: contact.gender === 'MALE' ? t.contacts.male : t.contacts.female,
    } : null,
    contact.status_id ? {
      key: 'status',
      label: t.detail.maritalLabel,
      value: listLabel('marital', lang, contact.status_id, maritalLabels[contact.status_id] ?? contact.status_id),
    } : null,
    contact.relationship_status === 'SINGLE' || contact.relationship_status === 'PARTNERED' || contact.relationship_status === 'COHABITING' ? {
      key: 'relationshipStatus',
      label: t.contacts.relationshipStatus,
      value: contact.relationship_status === 'SINGLE'
        ? t.contacts.relationshipSingle
        : contact.relationship_status === 'PARTNERED' ? t.contacts.relationshipPartnered : t.contacts.relationshipCohabiting,
    } : null,
    typeof contact.children_count === 'number' && contact.children_count > 0 ? {
      key: 'children',
      label: t.contacts.children,
      value: String(contact.children_count),
    } : null,
  ].filter(Boolean) as { key: string; label: string; value: string; helperText?: string | null }[];

  // Optional cards the contact has no data for stay folded; the fold is decided once when the contact loads.
  const sections: { key: string; label: string; node: React.ReactNode }[] = [
    { key: 'phones', label: t.contactInfo.phones, node: <ContactInfoCard part="phones" contactId={contactId} initialPhones={phones} initialEmails={emails} /> },
    { key: 'emails', label: t.contactInfo.emails, node: <ContactInfoCard part="emails" contactId={contactId} initialPhones={phones} initialEmails={emails} /> },
    { key: 'notes', label: t.notes.title, node: <NotesCard contactId={contactId} initialNotes={notes} /> },
    { key: 'documents', label: t.documents.title, node: <DocumentsCard contactId={contactId} initialCards={identityCards} /> },
    { key: 'relationships', label: t.relationships.title, node: <RelationshipsCard contactId={contactId} initialRelationships={relationships} onNavigate={openContact} /> },
    { key: 'partnerships', label: t.partnerships.title, node: <PartnershipsCard contactId={contactId} initialPartnerships={partnerships} onNavigate={openContact} /> },
    { key: 'organizations', label: t.organizations.title, node: <OrganizationsCard contactId={contactId} birthdate={contact.birthdate} initialOrganizations={organizations} /> },
    { key: 'keywords', label: t.keywords.title, node: <KeywordsCard contactId={contactId} initialKeywords={keywords} /> },
    { key: 'nationalities', label: t.nationalities.title, node: <NationalitiesCard contactId={contactId} initialNationalities={nationalities} /> },
    { key: 'locations', label: t.locations.title, node: <LocationsCard contactId={contactId} initialLocations={locations} /> },
    { key: 'bank', label: t.bankAccounts.title, node: <BankAccountCard contactId={contactId} initialAccounts={bankAccounts} /> },
    { key: 'urls', label: t.urls.title, node: <UrlsCard contactId={contactId} initialUrls={contactUrls} /> },
  ];
  const collapsedSections = sections.filter(x => collapsedKeys.includes(x.key));

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {!embedded && <Stack.Screen options={{
        headerTitle: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 17, flexShrink: 1 }}>{`${contact.first_name ?? ''} ${contact.surname ?? ''}`.trim()}</Text>
            <PhotoHeaderButton photo={photo} />
          </View>
        ),
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.accent,
        headerTitleStyle: { color: colors.text, fontWeight: '700' },
        headerShadowVisible: false,
      }} />}
      {embedded && (
        <View style={[styles.embeddedHeader, isCompact && styles.embeddedHeaderCompact]}>
          <Text numberOfLines={1} style={[styles.embeddedTitle, isCompact && styles.embeddedTitleCompact, { color: colors.text }]}>{`${contact.first_name ?? ''} ${contact.surname ?? ''}`.trim()}</Text>
          <PhotoHeaderButton photo={photo} />
        </View>
      )}

      <ScrollView contentContainerStyle={[styles.content, isTablet && !isDesktop && styles.contentTablet, isDesktop && styles.contentDesktop, isCompact && styles.contentCompact]}>

        {/* Encabezado */}
        <View style={styles.headerContainer}>
          <ContactPhoto photo={photo} />
          {!!contact.deceased && (
            <View style={styles.deceasedRow} accessibilityRole="text">
              <Ionicons name="skull-outline" size={20} color={colors.destructiveText} />
              <Text style={[styles.deceasedText, { color: colors.destructiveText }]}>{t.contacts.deceased}</Text>
            </View>
          )}
          {(() => {
            const key = getZodiacKey(contact.birthdate);
            if (!key) return null;
            const z = t.zodiac[key];
            const symbol = getZodiacSymbol(contact.birthdate);
            return (
              <View style={styles.zodiacRow}>
                {symbol ? <Text style={styles.zodiacSymbol}>{symbol}</Text> : null}
                <Text style={[styles.zodiacName, { color: colors.textSecondary }]}>{z.name}</Text>
                <Text style={[styles.zodiacDesc, { color: colors.textSecondary }]}>{z.description}</Text>
              </View>
            );
          })()}
        </View>

        {/* Card detalles */}
        <View style={shared.card}>
          <View style={shared.cardHeader}>
            <Text style={shared.cardTitle}>{t.detail.details}</Text>
            <Pressable accessibilityRole="button" style={shared.addButton} onPress={() => setEditVisible(true)} accessibilityLabel={t.common.edit}>
              <View style={styles.editButtonRow}>
                <Ionicons name="pencil" size={15} color={colors.accent} />
                <Text style={shared.addButtonText}>{t.common.edit}</Text>
              </View>
            </Pressable>
          </View>

          {primaryDetailRows.map((row, i) => (
            <DetailInfoRow
              key={row.key}
              first={i === 0}
              label={row.label}
              value={row.value}
              helperText={row.helperText}
            />
          ))}

          {detailFields.filter(([key]) => key !== 'birthdate').map(([key, value]) => (
            <DetailInfoRow
              key={key}
              label={key.replace(/_/g, ' ').toUpperCase()}
              value={String(value)}
            />
          ))}
        </View>

        {sections.filter(x => !collapsedKeys.includes(x.key)).map(x => <React.Fragment key={x.key}>{x.node}</React.Fragment>)}
        {collapsedSections.length > 0 && (
          <MoreDetails count={collapsedSections.length} summary={collapsedSections.map(x => x.label).join(' · ')}>
            {collapsedSections.map(x => <React.Fragment key={x.key}>{x.node}</React.Fragment>)}
          </MoreDetails>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.common.deleteTitle}
          style={[styles.deleteContact, { borderColor: colors.destructive }]}
          onPress={handleDelete}
        >
          <Ionicons name="trash-outline" size={18} color={colors.destructiveText} />
          <Text style={[styles.deleteButtonText, { color: colors.destructiveText }]}>{t.common.deleteTitle}</Text>
        </Pressable>

      </ScrollView>

      <EditContactModal
        visible={editVisible}
        contact={contact}
        onClose={() => setEditVisible(false)}
        onSaved={updated => { setContact(updated); onChanged?.(); }}
      />
      <BottomTabBar />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F2F2F7' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  embeddedHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 32, paddingTop: 20 },
  embeddedTitle: { fontSize: 20, fontWeight: '700', flexShrink: 1 },
  embeddedHeaderCompact: { paddingHorizontal: 16, paddingTop: 4 },
  embeddedTitleCompact: { fontSize: 17 },
  content: { padding: 20, paddingBottom: 40, maxWidth: 900, width: '100%', alignSelf: 'center' },
  contentTablet: { paddingHorizontal: 24, paddingVertical: 24 },
  contentDesktop: { paddingHorizontal: 32, paddingVertical: 28 },
  contentCompact: { paddingHorizontal: 16, paddingVertical: 8 },

  headerContainer: { alignItems: 'center', marginBottom: 24 },
  deceasedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  deceasedText: { fontSize: 15, fontWeight: '600' },
  zodiacRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  zodiacSymbol: { fontSize: 20 },
  zodiacName: { fontSize: 13, fontWeight: '700', color: '#555' },
  zodiacDesc: { fontSize: 13, color: '#6C6C70', textAlign: 'center', flexShrink: 1 },

  card: {
    backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 16,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08, shadowRadius: 3, elevation: 2,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  cardActions: { flexDirection: 'row', gap: 8 },
  editButtonRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { fontSize: 13, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase' },

  editButton: { paddingHorizontal: 12, paddingVertical: 12, borderRadius: 8, borderWidth: 1, borderColor: '#0066D6', minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  editButtonText: { color: '#0066D6', fontSize: 14, fontWeight: '600' },
  deleteContact: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 12, borderWidth: 1, marginTop: 8 },
  deleteButton: { paddingHorizontal: 12, paddingVertical: 12, borderRadius: 8, borderWidth: 1, borderColor: '#FF3B30', minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  deleteButtonText: { color: '#FF3B30', fontSize: 14, fontWeight: '600' },

  errorText: { fontSize: 16, color: '#FF3B30', marginBottom: 10 },
  backLink: { fontSize: 16, color: '#0066D6' },
});
