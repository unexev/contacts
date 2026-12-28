<script>
  import { A, api, apiAll, apiRaw } from '$lib/api.svelte.js';
  import { contacts, loading, search } from '$lib/stores.svelte.js';
  import { t } from '$lib/i18n.svelte.js';
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { Search, RefreshCw, ArrowUpDown, Filter, X } from '@lucide/svelte';
  import { primaryPhone, primaryEmail } from '$lib/contactActions.js';
  import ContactActionsMenu from '$lib/components/ContactActionsMenu.svelte';
  import SearchBox from '$lib/components/contacts/SearchBox.svelte';
  import FilterPanel, { currentLabel } from '$lib/components/contacts/FilterPanel.svelte';
  import SortOptions from '$lib/components/contacts/SortOptions.svelte';
  import ContactRow from '$lib/components/contacts/ContactRow.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import { loadView, saveView } from '$lib/viewState.js';
  import { getCached, setCached, isFresh, cacheGeneration } from '$lib/cache.svelte.js';
  import { calculateAge, parseContactDate } from '$lib/date.js';
  import { searchChips, showSearchChips } from '$lib/searchQuery.js';
  import { parseAgeFilter, ageFilterActive, ageFilterLabel, searchWithAge } from '$lib/ageFilter.js';

  let debounceTimer = $state(null);
  let showFilters = $state(false);
  // Wide screens dock the filters as a permanent sidebar.
  let wide = $state(false);
  let filtersShown = $derived(showFilters || wide);
  let showSort = $state(false);

  // Restore the last applied sort and filters (search is intentionally not saved).
  const saved = loadView();

  let filterGender = $state(saved.filterGender);
  let filterBirthday = $state(saved.filterBirthday);
  let filterIDCard = $state(saved.filterIDCard);
  let filterOrganization = $state(saved.filterOrganization);
  let filterMaritalStatus = $state(saved.filterMaritalStatus);
  let filterPhone = $state(saved.filterPhone);
  let filterRelationship = $state(saved.filterRelationship);
  let filterChildren = $state(saved.filterChildren);
  let filterOrganizationId = $state(saved.filterOrganizationId);
  let filterAge = $state(saved.filterAge);
  // "Range" chosen but no age typed yet: the inputs stay open without filtering.
  let ageRangeOpen = $state(false);
  let ageTimer = null;

  let sortBy = $state(saved.sortBy);

  function persistView() {
    saveView({ sortBy, filterGender, filterBirthday, filterIDCard, filterOrganization, filterMaritalStatus, filterPhone, filterRelationship, filterChildren, filterOrganizationId, filterAge });
  }
  let loadError = $state(false);
  let syncing = $state(false);
  let searchHeight = $state(66);

  onMount(() => {
    const mq = window.matchMedia('(min-width: 1100px)');
    const sync = () => { wide = mq.matches; };
    sync();
    mq.addEventListener('change', sync);
    if (!A.token) { goto('/login'); mq.removeEventListener('change', sync); return; }
    loadContacts();
    loadMaritalStatuses();
    loadOrganizations();
    return () => mq.removeEventListener('change', sync);
  });

  let organizations = $state([]);

  async function loadOrganizations() {
    try {
      const list = await apiAll('/api/organizations');
      organizations = list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    } catch {
      // Without the list the saved choice still applies and can be removed from its chip.
    }
  }

  let maritalStatuses = $state([]);

  async function loadMaritalStatuses() {
    try {
      const data = await api('/api/marital-statuses');
      maritalStatuses = Array.isArray(data) ? data : (data?.statuses || []);
    } catch {
      // Without the list the filter still offers all / with / without.
    }
  }

  let fetchId = 0;

  // Query string for the current search and filters (without paging).
  function buildParams() {
    let params = ['limit=100'];
    const query = searchWithAge(search.value, filterAge);
    if (query) params.push(`search=${encodeURIComponent(query)}`);
    if (filterGender) params.push(`gender=${encodeURIComponent(filterGender)}`);
    if (filterBirthday === 'yes') params.push('has_birthday=true');
    if (filterBirthday === 'no') params.push('has_birthday=false');
    if (filterIDCard === 'yes') params.push('has_id_card=true');
    if (filterIDCard === 'no') params.push('has_id_card=false');
    if (filterOrganization === 'yes') params.push('has_organization=true');
    if (filterOrganization === 'no') params.push('has_organization=false');
    if (filterMaritalStatus === 'no') params.push('has_marital_status=false');
    else if (filterMaritalStatus) params.push(`status_id=${encodeURIComponent(filterMaritalStatus)}`);
    if (filterPhone === 'yes') params.push('has_phone=true');
    if (filterPhone === 'no') params.push('has_phone=false');
    if (filterRelationship) params.push(`relationship_status=${encodeURIComponent(filterRelationship)}`);
    if (filterChildren === 'yes') params.push('has_children=true');
    if (filterChildren === 'no') params.push('has_children=false');
    if (filterOrganization === 'specific' && filterOrganizationId) params.push(`organization_id=${encodeURIComponent(filterOrganizationId)}`);
    return params.join('&');
  }

  // Stale-while-revalidate: show cached data right away, refetch only when stale.
  function loadContacts() {
    const key = `contacts?${buildParams()}`;
    const cached = getCached(key);
    if (cached) {
      contacts.value = sortContacts(cached.data);
      loading.value = false;
      loadError = false;
    } else {
      // Nothing cached for this query: the list on screen belongs to another one.
      contacts.value = [];
    }
    if (!isFresh(key)) fetchContacts();
    else {
      // A fetch for the previous filters must not overwrite what is shown now.
      fetchId++;
      syncing = false;
    }
  }

  async function fetchContacts() {
    const myId = ++fetchId;
    const startedAt = cacheGeneration();
    const paramString = buildParams();
    const key = `contacts?${paramString}`;
    // Revalidating over data already on screen keeps it visible instead of the skeleton.
    const hasCached = !!getCached(key);
    loading.value = contacts.value.length === 0 && !hasCached;
    syncing = true;
    loadError = false;
    try {
      let offset = 0;
      let total = Infinity;
      const list = [];
      while (offset < total) {
        const raw = await apiRaw(`/api/contacts?${paramString}&offset=${offset}`);
        if (myId !== fetchId) return;
        const page = Array.isArray(raw?.data) ? raw.data : (Array.isArray(raw) ? raw : []);
        list.push(...page);
        total = Number.isFinite(raw?.total) ? raw.total : list.length;
        // Show the first page right away; later pages append in the background.
        // Over cached data, swap only once the whole list is in so the list does not shrink.
        if (!hasCached) contacts.value = sortContacts(list);
        if (offset === 0) loading.value = false;
        if (page.length === 0) break;
        offset += page.length;
      }
      contacts.value = sortContacts(list);
      setCached(key, list, startedAt);
    } catch (err) {
      if (myId !== fetchId) return;
      if (err.message === 'Invalid credentials') { goto('/login'); return; }
      loadError = true;
    } finally {
      if (myId === fetchId) {
        loading.value = false;
        syncing = false;
      }
    }
  }

  let showLetters = $derived(sortBy === 'firstname_az' || sortBy === 'surname_az');

  function letterOf(c) {
    const source = sortBy === 'surname_az' ? (c.surname || c.first_name) : (c.first_name || c.surname);
    const ch = String(source || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()[0]?.toUpperCase() || '';
    return /[A-Z]/.test(ch) ? ch : '#';
  }

  // Flat rows, with a letter header whenever the sort letter changes.
  let rows = $derived.by(() => {
    if (!showLetters) return contacts.value.map((contact) => ({ contact, key: contact.contact_id }));
    const out = [];
    let last = '';
    for (const contact of contacts.value) {
      const letter = letterOf(contact);
      if (letter !== last) {
        out.push({ letter, key: `letter-${out.length}` });
        last = letter;
      }
      out.push({ contact, key: contact.contact_id });
    }
    return out;
  });

  // The first letter shares a line with the action buttons instead of owning a header row.
  let firstLetter = $derived(rows[0]?.letter ?? '');
  let listRows = $derived(firstLetter ? rows.slice(1) : rows);

  function getAge(birthdate) {
    if (!birthdate) return 0;
    return calculateAge(birthdate) ?? 0;
  }

  function byName(a, b) {
    return (a.first_name || '').localeCompare(b.first_name || '') || (a.surname || '').localeCompare(b.surname || '');
  }

  function sortContacts(list) {
    const sorted = [...list];
    sorted.sort((a, b) => {
      const birthA = parseContactDate(a.birthdate);
      const birthB = parseContactDate(b.birthdate);
      switch (sortBy) {
        case 'firstname_az':
          return (a.first_name || '').localeCompare(b.first_name || '');
        case 'surname_az':
          return (a.surname || '').localeCompare(b.surname || '');
        case 'age_oldest':
          if (!birthA && birthB) return 1;
          if (birthA && !birthB) return -1;
          if (!birthA || !birthB) return 0;
          return birthA.getTime() - birthB.getTime();
        case 'age_youngest':
          if (!birthA && birthB) return 1;
          if (birthA && !birthB) return -1;
          if (!birthA || !birthB) return 0;
          return birthB.getTime() - birthA.getTime();
        // Creation time, not last edit. Contacts with no known creation time (0) count as the oldest.
        case 'recent_newest':
          return (b.created_at || 0) - (a.created_at || 0) || byName(a, b);
        case 'recent_oldest':
          return (a.created_at || 0) - (b.created_at || 0) || byName(a, b);
        default:
          return 0;
      }
    });
    return sorted;
  }

  function onSearchInput(val) {
    search.value = val;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(loadContacts, 300);
  }

  let searchBox = $state(null);

  // Organization picked from the search box: shown as a chip inside it, same state as the filter.
  let orgChip = $derived(filterOrganization === 'specific' && filterOrganizationId
    ? (organizations.find(o => o.organization_id === filterOrganizationId)?.name ?? '…') : '');

  function pickOrganization(o) {
    clearTimeout(debounceTimer);
    search.value = '';
    filterOrganization = 'specific';
    setFilter('filterOrganizationId', o.organization_id);
  }

  function clearSearch() {
    clearTimeout(debounceTimer);
    search.value = '';
    loadContacts();
    searchBox?.focus();
  }

  // Parts of the query shown as chips (age filters, several `&` parts).
  let searchParts = $derived(showSearchChips(search.value) ? searchChips(search.value, t('contactsSearchAge')) : []);

  const TRI = [['', 'filterAll'], ['yes', 'filterWith'], ['no', 'filterWithout']];
  // Filters grouped by what they describe; the person's situation comes first
  // because it is what people filter by most.
  let filterSections = $derived([
    {
      label: 'filterSectionPerson',
      groups: [
        {
          name: 'filterAge',
          label: 'filterAge',
          value: ageFilterActive(filterAge) ? filterAge : (ageRangeOpen ? 'range' : ''),
          options: [['', 'filterAll'], [ageFilterActive(filterAge) ? filterAge : 'range', ageFilterActive(filterAge) ? ageFilterLabel(filterAge) : 'filterAgeRange']]
        },
        { name: 'filterMaritalStatus', label: 'filterMaritalStatus', value: filterMaritalStatus, options: [['', 'filterAll'], ...maritalStatuses.map(s => [s.status_id, s.marital_status]), ['no', 'filterUnspecified']] },
        { name: 'filterRelationship', label: 'filterRelationship', value: filterRelationship, options: [['', 'filterAllRelationship'], ['SINGLE', 'contactRelationshipSingle'], ['PARTNERED', 'contactRelationshipPartnered'], ['COHABITING', 'contactRelationshipCohabiting'], ['NONE', 'filterUnspecified']] },
        { name: 'filterChildren', label: 'filterChildren', value: filterChildren, options: [['', 'filterAll'], ['yes', 'filterWithChildren'], ['no', 'filterWithoutChildren']] },
        { name: 'filterGender', label: 'filterGender', value: filterGender, options: [['', 'filterAll'], ['MALE', 'filterMale'], ['FEMALE', 'filterFemale'], ['NONE', 'filterNoGender']] }
      ]
    },
    {
      label: 'filterSectionData',
      groups: [
        { name: 'filterPhone', label: 'filterPhone', value: filterPhone, options: TRI },
        { name: 'filterIDCard', label: 'filterIdCard', value: filterIDCard, options: TRI },
        { name: 'filterBirthday', label: 'filterBirthday', value: filterBirthday, options: TRI },
        { name: 'filterOrganization', label: 'filterOrganization', value: filterOrganization, options: [...TRI, ['specific', organizations.find(o => o.organization_id === filterOrganizationId)?.name ?? 'filterSpecific']] }
      ]
    }
  ]);

  // Applied filters, shown as removable chips while the panel is closed.
  let activeChips = $derived(
    filterSections.flatMap(section => section.groups)
      .filter(group => group.value !== '' && group.value !== 'range')
      // The specific organization already shows as a chip in the search box.
      .filter(group => !(group.name === 'filterOrganization' && orgChip))
      .map(group => ({ name: group.name, text: `${t(group.label)}: ${t(currentLabel(group))}` }))
  );

  function closePanels() {
    showFilters = false;
    showSort = false;
  }

  function onWindowKeydown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      closePanels();
      searchBox?.focus();
      return;
    }
    if (e.key === 'Escape' && (showFilters || showSort)) closePanels();
  }
  let resultsLabel = $derived(contacts.value.length === 1 ? t('filtersResultsOne') : t('filtersResultsMany').replace('{count}', contacts.value.length));

  // Filters apply as soon as one changes, like the search box.
  function setFilter(name, value) {
    if (name === 'filterGender') filterGender = value;
    else if (name === 'filterBirthday') filterBirthday = value;
    else if (name === 'filterIDCard') filterIDCard = value;
    else if (name === 'filterOrganization') {
      filterOrganization = value;
      if (value !== 'specific') filterOrganizationId = '';
    }
    else if (name === 'filterMaritalStatus') filterMaritalStatus = value;
    else if (name === 'filterPhone') filterPhone = value;
    else if (name === 'filterRelationship') filterRelationship = value;
    else if (name === 'filterChildren') filterChildren = value;
    else if (name === 'filterOrganizationId') filterOrganizationId = value;
    else if (name === 'filterAge') {
      // Picking "Range" only opens the inputs; the typed ages are the filter.
      ageRangeOpen = value !== '';
      if (value === 'range' || value === filterAge) return;
      filterAge = '';
    }
    persistView();
    loadContacts();
  }

  function clearFilters() {
    filterGender = '';
    filterBirthday = '';
    filterIDCard = '';
    filterOrganization = '';
    filterMaritalStatus = '';
    filterPhone = '';
    filterRelationship = '';
    filterChildren = '';
    filterOrganizationId = '';
    filterAge = '';
    ageRangeOpen = false;
    persistView();
    loadContacts();
  }

  function selectSort(val) {
    sortBy = val;
    showSort = false;
    persistView();
    contacts.value = sortContacts(contacts.value);
  }

  // ── Quick actions menu (see ContactActionsMenu) ──
  let menu = $state(null); // { contact, trigger }

  function openMenu(event, contact) {
    if (menu?.contact.contact_id === contact.contact_id) { closeMenu(true); return; }
    menu = { contact, trigger: event.currentTarget };
  }

  function closeMenu(restoreFocus = true) {
    const trigger = menu?.trigger;
    menu = null;
    if (restoreFocus) trigger?.focus();
  }

  let activeFilters = $derived(
    (filterGender ? 1 : 0) +
    (filterBirthday ? 1 : 0) +
    (filterIDCard ? 1 : 0) +
    (filterOrganization ? 1 : 0) +
    (filterMaritalStatus ? 1 : 0) +
    (filterPhone ? 1 : 0) +
    (filterRelationship ? 1 : 0) +
    (filterChildren ? 1 : 0) +
    (ageFilterActive(filterAge) ? 1 : 0)
  );

  // One end of the age range typed: applied after a short pause, like the search box.
  function setAgeEnd(end, text) {
    const digits = String(text).replace(/\D/g, '').slice(0, 3);
    const { min, max } = parseAgeFilter(filterAge);
    const lo = end === 'min' ? digits : (min ?? '');
    const hi = end === 'max' ? digits : (max ?? '');
    filterAge = lo === '' && hi === '' ? '' : `${lo}-${hi}`;
    ageRangeOpen = true;
    clearTimeout(ageTimer);
    ageTimer = setTimeout(() => { persistView(); loadContacts(); }, 300);
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div class="contacts-page animate-in" style="--search-h: {searchHeight}px">
  <h1 class="sr-only">{t('contactsTitle')}</h1>

  <SearchBox
    bind:this={searchBox}
    bind:height={searchHeight}
    value={search.value}
    {organizations}
    {orgChip}
    oninput={onSearchInput}
    onclear={clearSearch}
    onpick={pickOrganization}
    onremoveorg={() => setFilter('filterOrganization', '')}
  />

  {#if searchParts.length > 0}
    <ul class="search-chips" aria-label={t('contactsSearchChips')}>
      {#each searchParts as part, i}
        {#if i > 0}<li class="search-chip-and" aria-hidden="true">&amp;</li>{/if}
        <li class="search-chip">{part}</li>
      {/each}
    </ul>
  {/if}

  <div class="list-toolbar">
    {#if firstLetter}<h2 class="letter-head-inline">{firstLetter}</h2>{/if}
    <div class="toolbar-actions">
      <button class="icon-btn" onclick={() => fetchContacts()} title={t('contactsRefresh')} aria-label={t('contactsRefresh')} aria-busy={syncing} disabled={syncing}>
        <RefreshCw class={syncing ? 'spin-icon' : ''} size={18} />
      </button>
      <button class="icon-btn" class:active={showFilters} class:hide-wide={wide} onclick={() => { showFilters = !showFilters; showSort = false; }} title={t('contactsFilter')} aria-label={t('contactsFilter')}>
        <Filter size={18} />
        {#if activeFilters > 0}
          <span class="filter-badge">{activeFilters}</span>
        {/if}
      </button>
      <button class="icon-btn" class:active={showSort} class:hide-wide={wide} onclick={() => { showSort = !showSort; showFilters = false; }} title={t('contactsSort')} aria-label={t('contactsSort')}>
        <ArrowUpDown size={18} />
      </button>
    </div>
  </div>

  {#if (showFilters && !wide) || showSort}
    <button class="panel-backdrop" aria-label={t('filtersClose')} tabindex="-1" onclick={closePanels}></button>
  {/if}

  <div class="panel-anchor">
  {#if filtersShown}
    <FilterPanel
      sections={filterSections}
      docked={wide}
      {sortBy}
      onsort={selectSort}
      {resultsLabel}
      {activeFilters}
      onclear={clearFilters}
      onsetfilter={setFilter}
      {organizations}
      {filterOrganization}
      {filterOrganizationId}
      {filterAge}
      onageend={setAgeEnd}
    />
  {/if}

  {#if showSort}
    <div class="sort-panel" role="dialog" aria-label={t('sortTitle')}>
      <div class="sort-header">
        <span class="sort-title">{t('sortTitle')}</span>
      </div>
      <SortOptions {sortBy} onselect={selectSort} />
    </div>
  {/if}
  </div>

  {#if !filtersShown && activeChips.length > 0}
    <ul class="active-filters" aria-label={t('filtersTitle')}>
      {#each activeChips as chip (chip.name)}
        <li>
          <button class="active-chip" onclick={() => setFilter(chip.name, '')} aria-label="{t('filterRemove')}: {chip.text}">
            <span>{chip.text}</span>
            <X size={14} aria-hidden="true" />
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if loadError}
    <ErrorNotice message={t('contactsLoadError')} onretry={fetchContacts} />
  {/if}

  {#if loading.value && contacts.value.length === 0}
    <div class="contacts-list" aria-busy="true" aria-label={t('contactsLoading')} role="status">
      {#each Array(8) as _, i}
        <div class="list-item" aria-hidden="true">
          <span class="skeleton skeleton-circle" style="width:44px;height:44px"></span>
          <div class="list-item-content">
            <span class="skeleton skeleton-line" style="width:{55 + (i * 7) % 30}%;height:16px;margin-bottom:8px"></span>
            <span class="skeleton skeleton-line" style="width:{35 + (i * 11) % 25}%"></span>
          </div>
        </div>
      {/each}
    </div>
  {:else if contacts.value.length === 0 && !loadError && (activeFilters > 0 || search.value)}
    <div class="empty-state">
      <Search class="empty-state-icon" size={48} />
      <div class="empty-state-text">{t('contactsNoResults')}</div>
      <div class="empty-state-hint">{activeFilters > 0 ? t('contactsNoResultsFilters') : t('contactsNoResultsSearch')}</div>
      {#if activeFilters > 0}
        <button class="btn btn-secondary no-results-action" onclick={clearFilters}>{t('filtersClear')}</button>
      {/if}
    </div>
  {:else if contacts.value.length === 0 && !loadError}
    <div class="empty-state">
      <Search class="empty-state-icon" size={48} />
      <div class="empty-state-text">{t('contactsEmpty')}</div>
      <div class="empty-state-hint">{t('contactsEmptyHint')}</div>
    </div>
  {:else if contacts.value.length > 0}
    <div class="contacts-list">
      {#each listRows as row (row.key)}
        {#if row.letter}
          <h2 class="letter-head">{row.letter}</h2>
        {:else}
        <ContactRow
          contact={row.contact}
          {sortBy}
          menuOpen={menu?.contact.contact_id === row.contact.contact_id}
          onmore={(e) => openMenu(e, row.contact)}
        />
        {/if}
      {/each}
    </div>
  {/if}

  {#if menu}
    <ContactActionsMenu phone={primaryPhone(menu.contact)} email={primaryEmail(menu.contact)} canCall={!menu.contact.primary_phone_inactive} anchor={menu.trigger} onclose={closeMenu} />
  {/if}

  <button class="fab" aria-label={t('contactNew')} onclick={() => goto('/contacts/new')}>+</button>
</div>

<style>
  .contacts-page { padding-bottom: 80px; }

  .list-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
  }

  .letter-head-inline {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text2);
    padding: 0 4px;
  }

  .toolbar-actions {
    display: flex;
    gap: 4px;
    margin-left: auto;
  }

  .icon-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 8px;
    background: transparent;
    border: none;
    color: var(--accent-text);
    cursor: pointer;
    transition: background 0.15s;
    position: relative;
  }

  .icon-btn:hover {
    background: rgba(10, 132, 255, 0.1);
  }

  .icon-btn.active {
    background: rgba(10, 132, 255, 0.2);
  }

  .filter-badge {
    position: absolute;
    top: 2px;
    right: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--accent-strong);
    color: white;
    font-size: 0.625rem;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  /* Zero-height anchor: the panels float over the list instead of pushing it down. */
  .panel-anchor { position: relative; height: 0; }

  .panel-backdrop {
    position: fixed;
    inset: 0;
    z-index: 110;
    border: none;
    padding: 0;
    background: transparent;
    cursor: default;
  }

  .sort-panel {
    position: absolute;
    top: 4px;
    right: 0;
    z-index: 120;
    width: min(420px, 100%);
    max-height: calc(100vh - 220px);
    overflow-y: auto;
    overscroll-behavior: contain;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
  }

  /* Wide screens: the filters are a permanent sidebar left of the list (full height under the top bar; the layout shifts the list to make room). */
  .hide-wide { display: none; }

  @media (max-width: 600px) {
    .panel-backdrop { background: rgba(0, 0, 0, 0.4); }

    /* Bottom sheet above the tab bar, so the list keeps its full height. */
    .sort-panel {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      top: auto;
      width: auto;
      max-height: 80vh;
      border-radius: 16px 16px 0 0;
      padding-bottom: calc(16px + env(safe-area-inset-bottom));
      z-index: 120;
    }
  }

  .active-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0 0 12px;
    padding: 0;
    list-style: none;
  }

  .search-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin: 0 0 12px;
    padding: 0;
    list-style: none;
  }

  .search-chip {
    min-height: 28px;
    display: inline-flex;
    align-items: center;
    padding: 0 12px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--surface);
    color: var(--accent-text);
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .search-chip-and { color: var(--text2); font-size: 0.8125rem; font-weight: 600; }

  .active-chip {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0 10px 0 12px;
    border: 1px solid var(--border);
    border-radius: 18px;
    background: var(--surface);
    color: var(--accent-text);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }

  .active-chip:hover { background: var(--surface2); }

  .active-chip:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--accent) 45%, transparent);
    outline-offset: 2px;
  }

  .sort-panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .sort-header {
    padding: 14px 16px;
    border-bottom: 1px solid var(--border);
  }

  .sort-title {
    font-size: 1rem;
    font-weight: 600;
    color: var(--text);
  }

  .contacts-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  :global(.spin-icon) {
    animation: spin 0.9s linear infinite;
  }

  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.spin-icon) { animation: none; opacity: 0.5; }
  }

  .letter-head {
    position: sticky;
    top: var(--search-h, 66px);
    z-index: 40;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text2);
    padding: 6px 4px;
    background: var(--bg);
  }

  @media (min-width: 601px) {
    .letter-head { top: calc(56px + var(--search-h, 66px)); }
  }

  .no-results-action { margin-top: 16px; }

  .list-item {
    width: 100%;
    text-align: left;
    font-family: inherit;
  }

  .list-item-content {
    flex: 1;
    min-width: 0;
  }

  .empty-state-hint {
    font-size: 0.875rem;
    color: var(--text2);
    opacity: 0.7;
  }

</style>
