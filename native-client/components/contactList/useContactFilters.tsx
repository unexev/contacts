import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import Dropdown from '../Dropdown';
import { FILTER_OFF, type FilterGroup, type FilterSection } from '../FilterPanel';
import { getContactIdsWithCedula } from '../../utils/cedulaFilter';
import {
  AgeRange,
  CedulaFilter,
  ChildrenFilter,
  ContactListItem,
  filterContactsByAgeRange,
  filterContactsByCedula,
  filterContactsByChildren,
  filterContactsByGender,
  filterContactsByMaritalStatus,
  filterContactsByOrganization,
  filterContactsByPhone,
  filterContactsByRelationshipStatus,
  GenderFilter,
  getGenderFilterOptions,
  isAgeRangeActive,
  MaritalStatusFilter,
  OrganizationFilter,
  PhoneFilter,
  RelationshipStatusFilter,
  sortContacts,
  SortKey,
  SORT_OPTIONS,
} from '../../utils/contactList';
import { MaritalStatus } from '../../utils/context';
import { useI18n } from '../../utils/i18n';
import { listLabel } from '../../utils/listLabels';
import {
  getAllOrganizations,
  getContactIdsByOrganization,
  getContactIdsWithOrganization,
} from '../../utils/organizationFilter';
import { getContactIdsWithPhone } from '../../utils/phoneFilter';
import { useTheme } from '../../utils/theme';
import { parseView, serializeView, VIEW_STORAGE_KEY } from '../../utils/viewState';

/**
 * Sort and filter state of the contact list: remembered between sessions, plus the data the
 * filters need (which contacts have a phone, document or organization) and the panel sections.
 */
export function useContactFilters(contacts: ContactListItem[], getMaritalStatuses: () => Promise<MaritalStatus[]>) {
  const { t, lang } = useI18n();
  const { colors } = useTheme();

  const [sortKey, setSortKey] = useState<SortKey>('first_name');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>(null);
  const [birthdateFilter, setBirthdateFilter] = useState<'all' | 'with' | 'without'>('all');
  const [cedulaFilter, setCedulaFilter] = useState<CedulaFilter>({ mode: 'all' });
  const [cedulaIds, setCedulaIds] = useState<Set<string>>(new Set());
  const [phoneFilter, setPhoneFilter] = useState<PhoneFilter>({ mode: 'all' });
  const [phoneIds, setPhoneIds] = useState<Set<string>>(new Set());
  const [organizationFilter, setOrganizationFilter] = useState<OrganizationFilter>({ mode: 'all' });
  const [orgIds, setOrgIds] = useState<Set<string>>(new Set());
  const [specificOrgIds, setSpecificOrgIds] = useState<Set<string>>(new Set());
  const [organizations, setOrganizations] = useState<{ organization_id: string; name: string }[]>([]);
  const [maritalStatusFilter, setMaritalStatusFilter] = useState<MaritalStatusFilter>({ mode: 'all' });
  const [relationshipFilter, setRelationshipFilter] = useState<RelationshipStatusFilter>(null);
  const [childrenFilter, setChildrenFilter] = useState<ChildrenFilter>({ mode: 'all' });
  const [ageRange, setAgeRange] = useState<AgeRange>({});
  // "Range" picked but no age typed yet: keep the inputs open without filtering anything.
  const [ageRangeOpen, setAgeRangeOpen] = useState(false);
  const [maritalStatuses, setMaritalStatuses] = useState<MaritalStatus[]>([]);
  const [viewReady, setViewReady] = React.useState(false);
  const [organizationsLoaded, setOrganizationsLoaded] = React.useState(false);
  const genderFilterOptions = React.useMemo(() => getGenderFilterOptions(t), [t]);

  const refreshCedulaIds = React.useCallback(async () => {
    const ids = await getContactIdsWithCedula();
    setCedulaIds(ids);
  }, []);

  const refreshPhoneIds = React.useCallback(async () => {
    setPhoneIds(await getContactIdsWithPhone());
  }, []);

  const refreshOrganizationData = React.useCallback(async () => {
    const [ids, orgs] = await Promise.all([
      getContactIdsWithOrganization(),
      getAllOrganizations(),
    ]);
    setOrgIds(ids);
    setOrganizations(orgs);
    setOrganizationsLoaded(true);
  }, []);

  const refreshFilterData = React.useCallback(async () => {
    await refreshCedulaIds();
    await refreshPhoneIds();
    await refreshOrganizationData();
  }, [refreshCedulaIds, refreshPhoneIds, refreshOrganizationData]);

  // The marital status options come from the database, so load them before opening the filters.
  const reloadMaritalStatuses = React.useCallback(() => {
    getMaritalStatuses().then(setMaritalStatuses).catch(() => {});
  }, [getMaritalStatuses]);

  React.useEffect(() => {
    getMaritalStatuses().then(setMaritalStatuses);
  }, [getMaritalStatuses]);

  React.useEffect(() => {
    refreshCedulaIds();
    refreshPhoneIds();
    refreshOrganizationData();
  }, [refreshCedulaIds, refreshPhoneIds, refreshOrganizationData, contacts]);

  React.useEffect(() => {
    if (organizationFilter.mode !== 'specific' || !organizationFilter.organizationId) {
      setSpecificOrgIds(new Set());
      return;
    }
    let cancelled = false;
    getContactIdsByOrganization(organizationFilter.organizationId).then(ids => {
      if (!cancelled) setSpecificOrgIds(ids);
    });
    return () => { cancelled = true; };
  }, [organizationFilter, contacts]);

  // Restore the sort and filters of the last session (search text is not remembered).
  React.useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(VIEW_STORAGE_KEY)
      .then(parseView, () => parseView(null))
      .then(saved => {
        if (cancelled) return;
        setSortKey(saved.sortKey);
        setGenderFilter(saved.genderFilter);
        setBirthdateFilter(saved.birthdateFilter);
        setCedulaFilter(saved.cedulaFilter);
        setPhoneFilter(saved.phoneFilter);
        setOrganizationFilter(saved.organizationFilter);
        setMaritalStatusFilter(saved.maritalStatusFilter);
        setRelationshipFilter(saved.relationshipFilter);
        setChildrenFilter(saved.childrenFilter);
        setAgeRange(saved.ageRange);
        setViewReady(true);
      });
    return () => { cancelled = true; };
  }, []);

  // Save it on every change, but only after restoring so the defaults never overwrite it.
  React.useEffect(() => {
    if (!viewReady) return;
    AsyncStorage.setItem(VIEW_STORAGE_KEY, serializeView({
      sortKey, genderFilter, birthdateFilter, cedulaFilter, phoneFilter, organizationFilter,
      maritalStatusFilter, relationshipFilter, childrenFilter, ageRange,
    })).catch(() => {});
  }, [viewReady, sortKey, genderFilter, birthdateFilter, cedulaFilter, phoneFilter, organizationFilter,
    maritalStatusFilter, relationshipFilter, childrenFilter, ageRange]);

  // A remembered organization or marital status may no longer exist: drop it instead of
  // showing an empty list with no way to tell why.
  React.useEffect(() => {
    // 'specific' with nothing picked yet is the picker being open, not a stale choice.
    if (organizationsLoaded && organizationFilter.mode === 'specific' && organizationFilter.organizationId
      && !organizations.some(o => o.organization_id === organizationFilter.organizationId)) {
      setOrganizationFilter({ mode: 'all' });
    }
  }, [organizationsLoaded, organizations, organizationFilter]);

  React.useEffect(() => {
    if (maritalStatuses.length > 0 && maritalStatusFilter.mode === 'specific' && maritalStatusFilter.statusId
      && !maritalStatuses.some(m => m.status_id === maritalStatusFilter.statusId)) {
      setMaritalStatusFilter({ mode: 'all' });
    }
  }, [maritalStatuses, maritalStatusFilter]);

  /** Applies every filter, then the sort. */
  const filterAndSort = (list: ContactListItem[]) => {
    const genderFiltered = filterContactsByGender(list, genderFilter);
    const birthdateFiltered = birthdateFilter === 'all'
      ? genderFiltered
      : genderFiltered.filter(c => {
        const hasBirthdate = !!(c.birthdate && String(c.birthdate).trim());
        return birthdateFilter === 'with' ? hasBirthdate : !hasBirthdate;
      });
    const cedulaFiltered = filterContactsByCedula(birthdateFiltered, cedulaFilter, cedulaIds);
    const phoneFiltered = filterContactsByPhone(cedulaFiltered, phoneFilter, phoneIds);
    const organizationFiltered = filterContactsByOrganization(phoneFiltered, organizationFilter, orgIds, specificOrgIds);
    const maritalFiltered = filterContactsByMaritalStatus(organizationFiltered, maritalStatusFilter);
    const relationshipFiltered = filterContactsByRelationshipStatus(maritalFiltered, relationshipFilter);
    const childrenFiltered = filterContactsByChildren(relationshipFiltered, childrenFilter);
    const ageFiltered = filterContactsByAgeRange(childrenFiltered, ageRange);
    return sortContacts(ageFiltered, sortKey);
  };

  const clearAllFilters = () => {
    setGenderFilter(null);
    setBirthdateFilter('all');
    setCedulaFilter({ mode: 'all' });
    setPhoneFilter({ mode: 'all' });
    setOrganizationFilter({ mode: 'all' });
    setMaritalStatusFilter({ mode: 'all' });
    setRelationshipFilter(null);
    setChildrenFilter({ mode: 'all' });
    setAgeRange({});
    setAgeRangeOpen(false);
  };

  // Filters grouped by what they describe; the person's situation comes first.
  const filterSections = React.useMemo<FilterSection[]>(() => {
    const tri = (withLabel: string, withoutLabel: string, allLabel = t.contacts.all) => [
      { key: 'all', label: allLabel },
      { key: 'with', label: withLabel },
      { key: 'without', label: withoutLabel },
    ];
    const ageActive = isAgeRangeActive(ageRange);
    const { min, max } = ageRange;
    const ageRangeLabel = !ageActive ? t.contacts.ageFilterRange
      : min != null && max != null ? (min === max ? String(min) : `${Math.min(min, max)}–${Math.max(min, max)}`)
      : min != null ? `≥ ${min}` : `≤ ${max}`;
    const setAgeEnd = (end: 'min' | 'max', text: string) => {
      const digits = text.replace(/\D/g, '').slice(0, 3);
      setAgeRange(prev => {
        const next = { ...prev };
        if (digits) next[end] = Math.min(parseInt(digits, 10), 150); else delete next[end];
        return next;
      });
    };
    const person: FilterGroup[] = [
      {
        key: 'age',
        label: t.contacts.ageFilter,
        selectedKey: ageActive || ageRangeOpen ? 'range' : 'all',
        options: [
          { key: 'all', label: t.contacts.all },
          { key: 'range', label: ageRangeLabel },
        ],
        onSelect: key => {
          setAgeRangeOpen(key === 'range');
          if (key !== 'range') setAgeRange({});
        },
        extra: ageActive || ageRangeOpen ? (
          <View style={styles.ageRangeWrapper}>
            <View style={styles.ageRangeRow}>
              {(['min', 'max'] as const).map(end => (
                <View key={end} style={styles.ageRangeField}>
                  <Text style={[styles.ageRangeLabel, { color: colors.textSecondary }]}>{end === 'min' ? t.contacts.ageFrom : t.contacts.ageTo}</Text>
                  <TextInput
                    style={[styles.ageRangeInput, { color: colors.text, backgroundColor: colors.surface2, borderColor: colors.border }]}
                    value={ageRange[end] != null ? String(ageRange[end]) : ''}
                    onChangeText={text => setAgeEnd(end, text)}
                    keyboardType="number-pad"
                    inputMode="numeric"
                    maxLength={3}
                    placeholder={end === 'min' ? '23' : '24'}
                    placeholderTextColor={colors.placeholder}
                    accessibilityLabel={`${t.contacts.ageFilter}: ${end === 'min' ? t.contacts.ageFrom : t.contacts.ageTo}`}
                  />
                </View>
              ))}
            </View>
            <Text style={[styles.ageRangeHint, { color: colors.textSecondary }]}>{t.contacts.ageFilterHint}</Text>
          </View>
        ) : undefined,
      },
      {
        key: 'marital',
        label: t.contacts.maritalFilter,
        selectedKey: maritalStatusFilter.mode === 'specific' ? (maritalStatusFilter.statusId ?? 'all') : maritalStatusFilter.mode,
        options: [
          { key: 'all', label: t.contacts.all },
          { key: 'with', label: t.contacts.maritalFilterWith },
          ...maritalStatuses.map(s => ({ key: s.status_id, label: listLabel('marital', lang, s.status_id, s.marital_status) })),
          { key: 'without', label: t.contacts.maritalFilterWithout },
        ],
        onSelect: key => setMaritalStatusFilter(
          key === 'all' || key === 'with' || key === 'without' ? { mode: key } : { mode: 'specific', statusId: key },
        ),
      },
      {
        key: 'relationship',
        label: t.contacts.relationshipStatus,
        selectedKey: relationshipFilter ?? 'all',
        options: [
          { key: 'all', label: t.contacts.all },
          { key: 'SINGLE', label: t.contacts.relationshipSingle },
          { key: 'PARTNERED', label: t.contacts.relationshipPartnered },
          { key: 'COHABITING', label: t.contacts.relationshipFilterCohabiting },
          { key: 'UNSPECIFIED', label: t.common.unspecified },
        ],
        onSelect: key => setRelationshipFilter(key === 'all' ? null : (key as RelationshipStatusFilter)),
      },
      {
        key: 'children',
        label: t.contacts.children,
        selectedKey: childrenFilter.mode,
        options: tri(t.contacts.childrenFilterWith, t.contacts.childrenFilterWithout),
        onSelect: key => setChildrenFilter({ mode: key as 'all' | 'with' | 'without' }),
      },
      {
        key: 'gender',
        label: t.contacts.gender,
        selectedKey: genderFilter ?? 'all',
        options: genderFilterOptions.map(o => ({ key: o.value ?? 'all', label: o.label })),
        onSelect: key => setGenderFilter(key === 'all' ? null : (key as GenderFilter)),
      },
    ];
    const data: FilterGroup[] = [
      {
        key: 'phone',
        label: t.contacts.phoneFilter,
        selectedKey: phoneFilter.mode,
        options: tri(t.contacts.phoneFilterWith, t.contacts.phoneFilterWithout),
        onSelect: key => setPhoneFilter({ mode: key as 'all' | 'with' | 'without' }),
      },
      {
        key: 'doc',
        label: t.contacts.docFilter,
        selectedKey: cedulaFilter.mode,
        options: tri(t.contacts.docFilterWith, t.contacts.docFilterWithout),
        onSelect: key => setCedulaFilter({ mode: key as 'all' | 'with' | 'without' }),
      },
      {
        key: 'birthdate',
        label: t.contacts.birthdate,
        selectedKey: birthdateFilter,
        options: tri(t.contacts.birthdateWith, t.contacts.birthdateWithout, t.contacts.birthdateAll),
        onSelect: key => setBirthdateFilter(key as 'all' | 'with' | 'without'),
      },
      {
        key: 'organization',
        label: t.contacts.orgFilter,
        selectedKey: organizationFilter.mode,
        options: [
          ...tri(t.contacts.orgFilterWith, t.contacts.orgFilterWithout),
          { key: 'specific', label: t.contacts.orgFilterSpecific },
        ],
        onSelect: key => setOrganizationFilter(prev => ({
          mode: key as OrganizationFilter['mode'],
          organizationId: key === 'specific' ? prev.organizationId : undefined,
        })),
        extra: organizationFilter.mode === 'specific' ? (
          <View style={styles.orgPickerWrapper}>
            <Dropdown
              options={organizations.map(o => ({ label: o.name, value: o.organization_id }))}
              value={organizationFilter.organizationId ?? null}
              onSelect={(val) => setOrganizationFilter({ mode: 'specific', organizationId: val ?? undefined })}
              placeholder={t.contacts.orgFilterSelectPlaceholder}
            />
          </View>
        ) : undefined,
      },
    ];
    return [
      { title: t.contactList.filterSectionPerson, groups: person },
      { title: t.contactList.filterSectionData, groups: data },
    ];
  }, [t, lang, colors, ageRange, ageRangeOpen, maritalStatuses, maritalStatusFilter, relationshipFilter, childrenFilter, genderFilter, genderFilterOptions,
      phoneFilter, cedulaFilter, birthdateFilter, organizationFilter, organizations]);

  // Docked sidebar only: sorting as one more row, so it is not counted as an active filter.
  const sortSection: FilterSection = {
    title: t.contactList.sortBy,
    groups: [{
      key: 'sort',
      label: t.contactList.sortBy,
      selectedKey: sortKey,
      options: SORT_OPTIONS.map(o => ({ key: o.key, label: (t.contactList as any)[o.transKey] })),
      onSelect: key => setSortKey(key as typeof sortKey),
    }],
  };

  const activeFilterGroups = React.useMemo(
    () => filterSections.flatMap(section => section.groups).filter(g => g.selectedKey !== FILTER_OFF),
    [filterSections],
  );

  const removeFilter = (key: string) => {
    filterSections.flatMap(section => section.groups).find(g => g.key === key)?.onSelect(FILTER_OFF);
  };

  return {
    sortKey, setSortKey,
    organizationFilter, setOrganizationFilter, organizations,
    filterSections, sortSection, activeFilterGroups,
    filterAndSort, clearAllFilters, removeFilter,
    refreshFilterData, reloadMaritalStatuses,
  };
}

const styles = StyleSheet.create({
  orgPickerWrapper: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  ageRangeWrapper: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, gap: 8 },
  ageRangeRow: { flexDirection: 'row', gap: 12 },
  ageRangeField: { flex: 1, gap: 4 },
  ageRangeLabel: { fontSize: 13 },
  ageRangeInput: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  ageRangeHint: { fontSize: 12 },
});
