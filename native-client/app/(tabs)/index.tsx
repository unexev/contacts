import ContactListSkeleton from '../../components/ContactListSkeleton';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ContactActionsMenu from '../../components/ContactActionsMenu';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import AdBanner from '../../components/AdBanner';
import {
  applyAgeFilter,
  ContactListItem,
  getSearchChips,
  parseSearchFilter,
  partnerIds,
} from '../../utils/contactList';
import FilterPanel, { ActiveFilterChips, selectedLabel } from '../../components/FilterPanel';
import ContactRow from '../../components/contactList/ContactRow';
import NewContactSheet from '../../components/contactList/NewContactSheet';
import SortSheet from '../../components/contactList/SortSheet';
import { useContactFilters } from '../../components/contactList/useContactFilters';
import { useContacts } from '../../utils/context';
import ContactDetailView from '../../components/contact/ContactDetailView';
import { useAuth } from '../../utils/authContext';
import { requestApi } from '../../utils/apiClient';
import { loadPhotoUrlPages } from '../../utils/photoApi';

const PHOTO_URLS_KEY = 'contacts_photo_urls';
import { useToast } from '../../utils/toast';
import { useTheme } from '../../utils/theme';
import { useI18n } from '../../utils/i18n';
import { useResponsive } from '../../utils/responsive';
import { rescheduleExpiredBirthdayNotifications } from '../../utils/notifications';

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function HomeScreen() {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<TextInput>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [filterModalVisible, setFilterModalVisible] = useState(false);

  const router = useRouter();
  const { contacts, contactsLoading, fetchContacts, getMaritalStatuses, searchContacts, getPartnerLinks } = useContacts();
  const { t } = useI18n();
  const showToast = useToast();
  const { apiSession } = useAuth();
  const {
    sortKey, setSortKey,
    organizationFilter, setOrganizationFilter, organizations,
    filterSections, sortSection, activeFilterGroups,
    filterAndSort, clearAllFilters, removeFilter,
    refreshFilterData, reloadMaritalStatuses,
  } = useContactFilters(contacts, getMaritalStatuses);
  // Photos are not part of the local data: the signed URLs come from the API and expire after an hour.
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const photoLoadId = useRef(0);
  const loadPhotoUrls = useCallback(async () => {
    const loadId = ++photoLoadId.current;
    if (!apiSession) { setPhotoUrls({}); return; }
    // The last known URLs show at once (the image cache serves them by key); the fresh ones replace them.
    try {
      const saved = await AsyncStorage.getItem(PHOTO_URLS_KEY);
      if (saved && loadId === photoLoadId.current) setPhotoUrls((prev) => (Object.keys(prev).length ? prev : JSON.parse(saved)));
    } catch {}
    const { urls, complete } = await loadPhotoUrlPages(
      (offset, limit) => requestApi(`/api/contacts?limit=${limit}&offset=${offset}`),
      (page) => { if (loadId === photoLoadId.current) setPhotoUrls((prev) => ({ ...prev, ...page })); },
    );
    if (!complete) { console.warn('photo urls: the contact list could not be read completely'); return; }
    if (loadId !== photoLoadId.current) return;
    setPhotoUrls(urls);
    try { await AsyncStorage.setItem(PHOTO_URLS_KEY, JSON.stringify(urls)); } catch {}
  }, [apiSession]);
  const { isDesktop: wideWindow, isTablet: tabletWidth, isWide: split, isCompact, width, r } = useResponsive();
  // When split, the list is a side pane and the detail opens next to it instead of replacing it.
  const isDesktop = wideWindow && !split;
  const isTablet = tabletWidth && !split;
  // Web and desktop with room: the filters live in a permanent left sidebar instead of a modal.
  const dockFilters = Platform.OS === 'web' && split && width >= 1100;
  // Sidebar and list grow with the window so big screens keep the same proportions.
  const sidebarWidth = Math.min(420, Math.max(340, Math.round(width * 0.2)));
  const listWidth = Math.min(520, Math.max(400, Math.round(width * 0.26)));
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const { colors } = useTheme();

  const [searchResults, setSearchResults] = React.useState<ContactListItem[]>([]);
  // Query the current results belong to; differs from searchQuery while the debounced search runs.
  const [settledQuery, setSettledQuery] = React.useState('');
  const [actionsFor, setActionsFor] = React.useState<any>(null);

  React.useEffect(() => {
    fetchContacts().then(loaded => {
      rescheduleExpiredBirthdayNotifications(loaded);
    });
  }, [fetchContacts]);

  const showChips = React.useMemo(
    () => searchQuery.split('&').filter(p => p.trim()).length > 1 || parseSearchFilter(searchQuery).type !== 'text',
    [searchQuery],
  );

  // Web: Ctrl/Cmd+K or F focuses the search field, Ctrl/Cmd+N opens the new-contact form,
  // Escape closes the open detail pane. Handlers read the latest state through a ref.
  const keyActions = useRef({ openNew: () => {}, closePane: () => {}, modalOpen: false });
  React.useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && (key === 'k' || key === 'f')) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (mod && key === 'n' && !keyActions.current.modalOpen) {
        e.preventDefault();
        keyActions.current.openNew();
      } else if (key === 'escape' && !keyActions.current.modalOpen && document.activeElement === document.body) {
        keyActions.current.closePane();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const chips = React.useMemo(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return [];
    return getSearchChips(searchQuery, t.contacts.searchAgeLabel);
  }, [searchQuery, t.contacts.searchAgeLabel]);

  React.useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) { setSearchResults([]); return; }

    // Keep the trailing space: it marks the last word as finished (whole-word match).
    const parts = searchQuery.split('&').map(p => p.trimStart()).filter(p => p.trim());
    const timer = setTimeout(async () => {
      const resultSets: ContactListItem[][] = await Promise.all(
        parts.map(part => {
          const f = parseSearchFilter(part);
          if (f.type === 'age') return Promise.resolve(applyAgeFilter(contacts, f.op, f.value));
          if (f.type === 'partner') {
            return Promise.all([searchContacts(f.value), getPartnerLinks()]).then(([named, links]) => {
              const ids = partnerIds(new Set(named.map(c => c.contact_id)), links, f.shared);
              return contacts.filter(c => ids.has(c.contact_id));
            });
          }
          return searchContacts(part);
        })
      );
      if (resultSets.length === 0) { setSearchResults([]); setSettledQuery(trimmed); return; }
      const idSets = resultSets.map(r => new Set(r.map((c: ContactListItem) => c.contact_id)));
      setSearchResults(resultSets[0].filter((c: ContactListItem) => idSets.every(s => s.has(c.contact_id))));
      setSettledQuery(trimmed);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery, searchContacts, getPartnerLinks, contacts]);

  const handleRefresh = React.useCallback(async () => {
    await fetchContacts();
    await refreshFilterData();
    await loadPhotoUrls();
  }, [fetchContacts, refreshFilterData, loadPhotoUrls]);

  useFocusEffect(useCallback(() => {
    fetchContacts();
    loadPhotoUrls();
    setModalVisible(false);
    setSortModalVisible(false);
  }, [loadPhotoUrls]));

  const baseContacts = searchQuery.trim() ? searchResults : contacts;
  const filteredContacts = filterAndSort(baseContacts);

  const sections = React.useMemo(() => {
    if (filteredContacts.length === 0) return [];
    const isAgeSort = sortKey === 'age_asc' || sortKey === 'age_desc';
    const isInsertionSort = sortKey === 'insertion_asc' || sortKey === 'insertion_desc';
    if (isAgeSort || isInsertionSort) return [{ title: '', data: filteredContacts }];
    const map = new Map<string, ContactListItem[]>();
    for (const c of filteredContacts) {
      const letter = sortKey === 'surname'
        ? (c.surname?.[0]?.toUpperCase() ?? '#')
        : (c.first_name?.[0]?.toUpperCase() ?? '#');
      if (!map.has(letter)) map.set(letter, []);
      map.get(letter)!.push(c);
    }
    return Array.from(map.entries()).map(([title, data]) => ({ title, data }));
  }, [filteredContacts, sortKey]);


  const openFilters = () => {
    reloadMaritalStatuses();
    setFilterModalVisible(true);
  };

  // Organization picked from the search box: a chip inside it, same state as the specific-organization filter.
  const orgChip = organizationFilter.mode === 'specific' && organizationFilter.organizationId
    ? organizations.find(o => o.organization_id === organizationFilter.organizationId)?.name ?? '…' : '';
  const [orgActive, setOrgActive] = useState(-1);
  const orgSuggestions = React.useMemo(() => {
    const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const q = fold(searchQuery);
    if (orgChip || q.length < 2) return [];
    return organizations.filter(o => fold(o.name).includes(q)).slice(0, 5);
  }, [searchQuery, orgChip, organizations]);
  React.useEffect(() => setOrgActive(-1), [searchQuery]);
  const pickOrganization = (organizationId: string) => {
    setSearchQuery('');
    setOrganizationFilter({ mode: 'specific', organizationId });
    searchInputRef.current?.focus();
  };
  const onSearchKey = (key: string) => {
    if (key === 'Escape') setSearchQuery('');
    else if (key === 'Backspace' && orgChip && !searchQuery) setOrganizationFilter({ mode: 'all' });
    else if ((key === 'ArrowDown' || key === 'ArrowUp') && orgSuggestions.length > 0) {
      const n = orgSuggestions.length;
      setOrgActive(i => (key === 'ArrowDown' ? (i + 1) % n : (i - 1 + n) % n));
    }
  };

  const activeFilterChips = activeFilterGroups.filter(g => !(g.key === 'organization' && orgChip)).map(g => ({ key: g.key, text: `${g.label}: ${selectedLabel(g)}` }));

  const handleOpenModal = () => setModalVisible(true);

  const handleCreated = async (contactId: string) => {
    setModalVisible(false);
    await fetchContacts();
    if (split) setSelectedId(contactId); else router.push(`/contact/${contactId}`);
  };

  keyActions.current = {
    openNew: handleOpenModal,
    closePane: () => setSelectedId(null),
    modalOpen: modalVisible,
  };

  return (
    <View style={[styles.container, split && styles.splitRow, { backgroundColor: colors.bg }]}>
      <Stack.Screen options={{
        headerTitle: t.tabs.contacts,
        headerLargeTitle: true,
        headerTintColor: colors.text,
        headerShadowVisible: false,
        headerRight: () => (
          <View style={{ flexDirection: 'row', gap: 20, marginRight: 12 }}>
            <Pressable accessibilityRole="button" onPress={handleRefresh} onLongPress={() => showToast(t.common.refresh)} hitSlop={12} accessibilityLabel={t.common.refresh}>
              <Ionicons name="refresh" size={20} color={colors.accent} />
            </Pressable>
            {!dockFilters && (
              <Pressable accessibilityRole="button" onPress={openFilters} onLongPress={() => showToast(t.contactList.filters)} hitSlop={12} accessibilityLabel={t.contactList.filters}>
                <Ionicons name="filter" size={20} color={colors.accent} />
              </Pressable>
            )}
            {!dockFilters && (
              <Pressable accessibilityRole="button" onPress={() => setSortModalVisible(true)} onLongPress={() => showToast(t.contactList.sortBy)} hitSlop={12} accessibilityLabel={t.contactList.sortBy}>
                <Ionicons name="swap-vertical" size={20} color={colors.accent} />
              </Pressable>
            )}
          </View>
        ),
      }} />

      {dockFilters && (
        <View style={[styles.filterSidebar, { width: sidebarWidth, backgroundColor: colors.bg, borderRightColor: colors.border }]}>
          <FilterPanel
            title={t.contactList.filters}
            resultsLabel={`${filteredContacts.length} ${filteredContacts.length === 1 ? t.contactList.contact : t.contactList.contacts}`}
            clearLabel={t.contactList.filtersClear}
            canClear={activeFilterGroups.length > 0}
            onClear={clearAllFilters}
            sections={[sortSection, ...filterSections]}
          />
        </View>
      )}

      <View style={[split ? styles.listPane : styles.innerWrap, split && { borderRightColor: colors.border }, split && width < 1024 && { width: isCompact ? 300 : 340 }, split && width >= 1100 && { width: listWidth }]}>
        {/* Search bar */}
        <View style={[styles.searchWrap, isDesktop && styles.searchWrapDesktop, isCompact && styles.searchWrapCompact, { backgroundColor: colors.bg }]}>
          <View style={[styles.searchContainer, isDesktop && styles.searchContainerDesktop, { backgroundColor: colors.surface2, borderColor: searchFocused ? colors.accentDecor : colors.border }]}>
            <Ionicons name="search" size={16} color={colors.placeholder} style={styles.searchIcon} />
            {!!orgChip && (
              <View style={[styles.orgChip, { backgroundColor: colors.accentSubtle }]}>
                <Text style={[styles.orgChipText, { color: colors.accent }]} numberOfLines={1}>{orgChip}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`${t.contactList.filterRemove}: ${t.contacts.orgFilter} ${orgChip}`} onPress={() => setOrganizationFilter({ mode: 'all' })} hitSlop={8} style={styles.orgChipRemove}>
                  <Ionicons name="close" size={14} color={colors.accent} />
                </Pressable>
              </View>
            )}
            <TextInput
              ref={searchInputRef}
              style={[styles.searchInput, { color: colors.text }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onKeyPress={(e) => onSearchKey(e.nativeEvent.key)}
              onSubmitEditing={() => { if (orgActive >= 0 && orgSuggestions[orgActive]) pickOrganization(orgSuggestions[orgActive].organization_id); }}
              autoCorrect={false}
              spellCheck={false}
              accessibilityRole="search"
              accessibilityLabel={t.contacts.search}
              accessibilityHint={t.contacts.searchA11yHint}
              placeholder={t.contacts.searchHint}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholderTextColor={colors.placeholder}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel={t.common.clearSearch} onPress={() => setSearchQuery('')} hitSlop={8} style={styles.clearBtn}>
                <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
              </Pressable>
            )}
          </View>
        </View>

        {orgSuggestions.length > 0 && (
          <View accessibilityRole="list" style={[styles.orgSuggestions, isDesktop && styles.searchContainerDesktop, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {orgSuggestions.map((o, i) => (
              <Pressable
                key={o.organization_id}
                accessibilityRole="button"
                accessibilityState={{ selected: i === orgActive }}
                onPress={() => pickOrganization(o.organization_id)}
                style={({ pressed, hovered }: any) => [styles.orgSuggestion, (pressed || hovered || i === orgActive) && { backgroundColor: colors.surface2 }]}
              >
                <Text style={[styles.orgSuggestionLabel, { color: colors.textSecondary }]}>{t.contacts.orgFilter}</Text>
                <Text style={[styles.orgSuggestionName, { color: colors.text }]} numberOfLines={1}>{o.name}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {showChips && chips.length > 0 && (
          <View style={[styles.activeFilterRow, isDesktop && styles.activeFilterRowDesktop]}>
            {chips.map((chip, i) => (
              <React.Fragment key={i}>
                {i > 0 && <Text style={[styles.chipAnd, { color: colors.textSecondary }]}>&amp;</Text>}
                <View style={[styles.activeFilterChip, { backgroundColor: colors.accentSubtle }]}>
                  <Text style={[styles.activeFilterText, { color: colors.accent }]}>{chip}</Text>
                </View>
              </React.Fragment>
            ))}
          </View>
        )}

        {activeFilterChips.length > 0 && (
          <View style={[styles.appliedFilters, isDesktop && styles.activeFilterRowDesktop]}>
            <ActiveFilterChips chips={activeFilterChips} removeLabel={t.contactList.filterRemove} onRemove={removeFilter} />
          </View>
        )}

        <Text style={[styles.contactCount, isDesktop && styles.contactCountDesktop, { color: colors.textSecondary }]}>
          {filteredContacts.length} {filteredContacts.length === 1 ? t.contactList.contact : t.contactList.contacts}
        </Text>

        <View style={{ flex: 1 }}>
          {contactsLoading ? <ContactListSkeleton /> : (
          <SectionList
            sections={sections}
            extraData={photoUrls}
            keyExtractor={(item) => item.contact_id}
            stickySectionHeadersEnabled
            renderSectionHeader={({ section: { title } }) =>
              title ? (
                <View style={[styles.sectionHeader, { backgroundColor: colors.bg }, isDesktop && styles.sectionHeaderDesktop, { backgroundColor: colors.bg }]}>
                  <Text style={[styles.sectionHeaderText, { color: colors.textSecondary }]}>{title}</Text>
                </View>
              ) : null
            }
            ItemSeparatorComponent={() => (
              <View style={[styles.separator, isTablet && !isDesktop && styles.separatorTablet, isDesktop && styles.separatorDesktop, { backgroundColor: colors.separatorFine }]} />
            )}
            renderItem={({ item }) => (
              <ContactRow
                item={item}
                isTablet={isTablet}
                isDesktop={isDesktop}
                isCompact={isCompact}
                avatarSize={isCompact ? 36 : r(44, 46, 48)}
                photoUrl={photoUrls[item.contact_id]}
                selected={split && item.contact_id === selectedId}
                showAge={sortKey === 'age_asc' || sortKey === 'age_desc'}
                showOrganization={!!searchQuery.trim()}
                onPress={() => (split ? setSelectedId(item.contact_id) : router.push(`/contact/${item.contact_id}`))}
                onMore={() => setActionsFor(item)}
              />
            )}
            ListEmptyComponent={() => searchQuery.trim() && settledQuery !== searchQuery.trim() ? null : (
              <View style={styles.emptyContainer}>
                {contacts.length > 0 ? (
                  <>
                    <Text style={[styles.emptyTitle, { color: colors.text }]}>{t.contacts.noResults}</Text>
                    <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t.contacts.noResultsHint}</Text>
                    {searchQuery.length > 0 && (
                      <Pressable accessibilityRole="button" onPress={() => setSearchQuery('')} style={styles.emptyAction}>
                        <Text style={[styles.emptyActionText, { color: colors.accent }]}>{t.common.clearSearch}</Text>
                      </Pressable>
                    )}
                  </>
                ) : (
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t.contacts.empty}</Text>
                )}
              </View>
            )}
            contentContainerStyle={[styles.listContent, isDesktop && styles.listContentDesktop]}
          />
          )}

          <Pressable accessibilityRole="button" style={[styles.fab, isDesktop && styles.fabDesktop, isCompact && styles.fabCompact, { backgroundColor: colors.accentDecor, shadowColor: colors.accentDecor }]} onPress={handleOpenModal} accessibilityLabel={t.contacts.newContact}>
            <Ionicons name="add" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {split && (
        <View style={styles.detailPane}>
          {selectedId ? (
            <ContactDetailView
              key={selectedId}
              contactId={selectedId}
              embedded
              onSelect={setSelectedId}
              onChanged={fetchContacts}
              onDeleted={() => { setSelectedId(null); fetchContacts(); }}
            />
          ) : (
            <View style={styles.detailEmpty}>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t.detail.selectPrompt}</Text>
            </View>
          )}
        </View>
      )}

      <AdBanner />

      <ContactActionsMenu
        visible={!!actionsFor}
        name={actionsFor ? `${actionsFor.first_name ?? ''} ${actionsFor.surname ?? ''}`.trim() : ''}
        phone={actionsFor?.primary_phone ?? ''}
        email={actionsFor?.primary_email ?? ''}
        canCall={!actionsFor?.primary_phone_inactive}
        onClose={() => setActionsFor(null)}
      />

      <SortSheet visible={sortModalVisible} sortKey={sortKey} onSelect={setSortKey} onClose={() => setSortModalVisible(false)} />

      {/* Filter modal */}
      <Modal
        animationType="fade"
        transparent
        visible={filterModalVisible}
        onRequestClose={() => setFilterModalVisible(false)}
      >
        <Pressable accessible={false} style={[styles.modalOverlay, { backgroundColor: colors.overlay }]} onPress={() => setFilterModalVisible(false)}>
          <View
            style={[styles.filterSheet, { backgroundColor: colors.bg, borderColor: colors.border }]}
            onStartShouldSetResponder={() => true}
          >
            <FilterPanel
              title={t.contactList.filters}
              resultsLabel={`${filteredContacts.length} ${filteredContacts.length === 1 ? t.contactList.contact : t.contactList.contacts}`}
              clearLabel={t.contactList.filtersClear}
              canClear={activeFilterGroups.length > 0}
              onClear={clearAllFilters}
              sections={filterSections}
            />
          </View>
        </Pressable>
      </Modal>

      <NewContactSheet visible={modalVisible} onClose={() => setModalVisible(false)} onCreated={handleCreated} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F2F2F7' },
  splitRow: { flexDirection: 'row' },
  listPane: { width: 400, flexShrink: 0, alignSelf: 'stretch', borderRightWidth: StyleSheet.hairlineWidth },
  filterSidebar: { width: 340, flexShrink: 0, alignSelf: 'stretch', borderRightWidth: StyleSheet.hairlineWidth },
  detailPane: { flex: 1 },
  detailEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  innerWrap: {
    flex: 1,
    maxWidth: 1200,
    width: '100%',
    alignSelf: 'center',
  },

  // Search
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  searchWrapDesktop: { paddingHorizontal: 32 },
  searchWrapCompact: { paddingHorizontal: 12, paddingTop: 0, paddingBottom: 4 },
  fabCompact: { width: 48, height: 48, borderRadius: 24 },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
    borderWidth: 1,
  },
  searchContainerDesktop: { maxWidth: 600, width: '100%', alignSelf: 'center' },
  searchIcon: { marginRight: 8 },
  searchInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  orgChip: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingLeft: 10, marginRight: 8, maxWidth: '50%' },
  orgChipText: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  orgChipRemove: { padding: 6 },
  orgSuggestions: { marginHorizontal: 16, marginBottom: 8, borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  orgSuggestion: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16 },
  orgSuggestionLabel: { fontSize: 12 },
  orgSuggestionName: { fontSize: 15, flexShrink: 1 },
  clearBtn: {
    marginLeft: 6,
    marginRight: -6,
    padding: 8,
  },

  // Filter chips row
  activeFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 6,
    gap: 6,
  },
  activeFilterRowDesktop: { marginHorizontal: 32 },
  activeFilterChip: {
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  activeFilterText: { fontSize: 13, fontWeight: '600' },
  chipAnd: { fontSize: 12, fontWeight: '700' },

  // Count
  contactCount: { fontSize: 12, marginHorizontal: 16, marginBottom: 4 },
  contactCountDesktop: { marginHorizontal: 32, fontSize: 13 },

  // Section headers
  sectionHeader: {
    backgroundColor: '#F2F2F7',
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(60,60,67,0.15)',
  },
  sectionHeaderDesktop: { paddingHorizontal: 32 },
  sectionHeaderText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6C6C70',
    letterSpacing: 0.5,
  },

  // Row separator
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(60,60,67,0.15)',
    marginLeft: 72,
  },
  separatorTablet: { marginLeft: 78 },
  separatorDesktop: { marginLeft: 100 },

  // Contact row

  // List
  listContent: { paddingBottom: 100 },
  listContentDesktop: { paddingBottom: 120 },
  emptyContainer: { flex: 1, alignItems: 'center', marginTop: 60 },
  emptyTitle: { fontSize: 17, fontWeight: '600', marginBottom: 4 },
  emptyText: { fontSize: 16, color: '#6C6C70', textAlign: 'center', paddingHorizontal: 24 },
  emptyAction: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, marginTop: 8 },
  emptyActionText: { fontSize: 16, fontWeight: '600' },

  // FAB
  fab: {
    position: 'absolute', right: 20, bottom: 32,
    width: 56, height: 56, borderRadius: 28,
    alignItems: 'center', justifyContent: 'center',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4, shadowRadius: 16, elevation: 6,
  },
  fabDesktop: { right: 32, width: 60, height: 60, borderRadius: 30 },

  // Sort / filter modals
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  filterSheet: {
    width: '92%',
    maxWidth: 520,
    maxHeight: '85%',
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  appliedFilters: { marginHorizontal: 16, marginBottom: 8 },

  // Sheet (new contact modal)




});
