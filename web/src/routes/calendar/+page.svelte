<script>
  import { A, api, apiAll } from '$lib/api.svelte.js';
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { t, locale } from '$lib/i18n.svelte.js';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import { ChevronLeft, ChevronRight, Cake, Heart } from '@lucide/svelte';
  import { anniversaryDay } from '$lib/partnerships.js';
  import { calculateAge, parseContactDate } from '$lib/date.js';
  import { getCached, setCached, isFresh, cacheGeneration } from '$lib/cache.svelte.js';

  let currentMonth = $state(new Date().getMonth());
  let currentYear = $state(new Date().getFullYear());
  let birthdays = $state({});
  let loading = $state(false);
  let loadError = $state(false);
  let fetchId = 0;
  // Current partnerships that started in the shown month, by day: [{ contact_id, name, partner, years }].
  let anniversaries = $state({});
  let anniversaryFetchId = 0;
  let selectedDay = $state(null);
  let showModal = $state(false);

  onMount(() => {
    if (!A.token) { goto('/login'); return; }
    loadBirthdays();
  });

  function groupByDay(list) {
    const map = {};
    list.forEach(c => {
      if (!c.birthdate) return;
      const d = parseContactDate(c.birthdate);
      if (d) {
        const day = d.getDate();
        if (!map[day]) map[day] = [];
        map[day].push(c);
      }
    });
    return map;
  }

  // Stale-while-revalidate: show the cached month right away, refetch only when stale.
  function groupAnniversaries(list, year) {
    const map = {};
    for (const a of list || []) {
      const day = anniversaryDay(a.start_date, year);
      const years = year - Number(String(a.start_date).slice(0, 4));
      if (day === null || years <= 0) continue; // started this year or later: nothing to celebrate yet
      (map[day] ??= []).push({ contact_id: a.contact_id, name: a.contact_name, partner: a.partner_name, years });
    }
    return map;
  }

  // Anniversaries are an extra: a failure leaves the month without them instead of showing an error.
  async function loadAnniversaries() {
    const myId = ++anniversaryFetchId;
    const year = currentYear;
    try {
      const list = await api(`/api/anniversaries?month=${currentMonth + 1}`);
      if (myId === anniversaryFetchId) anniversaries = groupAnniversaries(Array.isArray(list) ? list : [], year);
    } catch (err) {
      if (myId === anniversaryFetchId) anniversaries = {};
    }
  }

  function loadBirthdays() {
    anniversaries = {};
    loadAnniversaries();
    const key = `birthdays:${currentYear}-${currentMonth}`;
    const cached = getCached(key);
    if (cached) {
      birthdays = groupByDay(cached.data);
      loading = false;
      loadError = false;
    }
    if (!isFresh(key)) fetchBirthdays();
    else fetchId++; // drop any in-flight fetch for the previous month
  }

  async function fetchBirthdays() {
    const myId = ++fetchId;
    const startedAt = cacheGeneration();
    const key = `birthdays:${currentYear}-${currentMonth}`;
    // Revalidating over a month already on screen keeps it un-dimmed.
    loading = !getCached(key);
    loadError = false;
    try {
      const list = await apiAll(`/api/birthdays?month=${currentMonth + 1}&year=${currentYear}`);
      if (myId !== fetchId) return;
      birthdays = groupByDay(list);
      setCached(key, list, startedAt);
    } catch (err) {
      if (myId !== fetchId) return;
      if (err.message === 'unauthorized' || err.message === 'Invalid credentials') { goto('/login'); return; }
      birthdays = {};
      loadError = true;
    } finally {
      if (myId === fetchId) loading = false;
    }
  }

  function prevMonth() {
    if (currentMonth === 0) {
      currentMonth = 11;
      currentYear--;
    } else {
      currentMonth--;
    }
    selectedDay = null;
    loadBirthdays();
  }

  function nextMonth() {
    if (currentMonth === 11) {
      currentMonth = 0;
      currentYear++;
    } else {
      currentMonth++;
    }
    selectedDay = null;
    loadBirthdays();
  }

  function getDaysInMonth() {
    return new Date(currentYear, currentMonth + 1, 0).getDate();
  }

  function getFirstDayOfMonth() {
    return new Date(currentYear, currentMonth, 1).getDay();
  }

  function isToday(day) {
    const today = new Date();
    return day === today.getDate() && currentMonth === today.getMonth() && currentYear === today.getFullYear();
  }

  function selectDay(day) {
    if (birthdays[day]?.length || anniversaries[day]?.length) {
      selectedDay = day;
      showModal = true;
    }
  }

  function getAge(birthdate, day) {
    if (!birthdate) return '';
    const age = calculateAge(birthdate);
    if (age === null) return '';
    const date = new Date(currentYear, currentMonth, day);
    const birth = parseContactDate(birthdate);
    if (!birth) return '';
    let ageAtDate = date.getFullYear() - birth.getFullYear();
    const m = date.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && date.getDate() < birth.getDate())) {
      ageAtDate--;
    }
    return t('calendarTurns').replace('{age}', ageAtDate);
  }

  function getInitials(c) {
    const f = (c.first_name || '')[0] || '';
    const s = (c.surname || '')[0] || '';
    return (f + s).toUpperCase() || '?';
  }

  let calendarDays = $derived(() => {
    const days = [];
    const firstDay = getFirstDayOfMonth();
    const totalDays = getDaysInMonth();
    for (let i = 0; i < firstDay; i++) {
      days.push({ day: null, key: `empty-${i}` });
    }
    for (let d = 1; d <= totalDays; d++) {
      days.push({ day: d, key: `day-${d}` });
    }
    return days;
  });

  function dayLabel(day) {
    const count = birthdays[day]?.length || 0;
    const annCount = anniversaries[day]?.length || 0;
    const name = t('monthsLong')[currentMonth];
    // Spanish writes months in lowercase inside a sentence.
    const month = locale.value === 'es' ? name.toLowerCase() : name;
    const base = count ? t('calendarDayBirthdays').replace('{day}', day).replace('{month}', month).replace('{count}', count) : `${day} ${month}`;
    return annCount ? `${base}, ${t('calendarDayAnniversaries').replace('{count}', annCount)}` : base;
  }

  function onWindowKeydown(event) {
    if (showModal && event.key === 'Escape') showModal = false;
  }

  let totalBirthdays = $derived(Object.values(birthdays).reduce((sum, arr) => sum + arr.length, 0));
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div class="calendar-page animate-in">
  <div class="calendar-header">
    <button class="btn-ghost" onclick={prevMonth} aria-label={t('calendarPrev')}>
      <ChevronLeft size={20} />
    </button>
    <h1 class="calendar-title">{t('monthsLong')[currentMonth]} {currentYear}</h1>
    <button class="btn-ghost" onclick={nextMonth} aria-label={t('calendarNext')}>
      <ChevronRight size={20} />
    </button>
  </div>

  {#if loadError}
    <ErrorNotice message={t('calendarLoadError')} onretry={fetchBirthdays} />
  {/if}

  <div class="calendar-grid" class:loading aria-busy={loading}>
    {#each t('days') as dayName}
      <div class="day-header">{dayName}</div>
    {/each}

    {#each calendarDays() as cell}
      {#if cell.day === null}
        <div class="day-cell empty"></div>
      {:else}
        <button
          class="day-cell"
          class:today={isToday(cell.day)}
          class:has-birthday={birthdays[cell.day]?.length || anniversaries[cell.day]?.length}
          aria-label={dayLabel(cell.day)}
          onclick={() => selectDay(cell.day)}
        >
          <span class="day-number">{cell.day}</span>
          {#if birthdays[cell.day]?.length || anniversaries[cell.day]?.length}
            <div class="birthday-dots">
              {#each { length: Math.min(birthdays[cell.day]?.length || 0, 3) } as _, i}
                <span class="dot"></span>
              {/each}
              {#if anniversaries[cell.day]?.length}<Heart size={10} class="anniversary-mark" aria-hidden="true" />{/if}
            </div>
          {/if}
        </button>
      {/if}
    {/each}
  </div>

  {#if totalBirthdays > 0}
    <div class="birthday-count">
      <Cake size={16} />
      <span>{t('calendarHasBirthdays').replace('{count}', totalBirthdays)}</span>
    </div>
  {/if}
</div>

{#if showModal && selectedDay && (birthdays[selectedDay] || anniversaries[selectedDay])}
  <div
    class="modal-overlay"
    role="button"
    tabindex="-1"
    onclick={() => showModal = false}
    onkeydown={(e) => e.key === 'Escape' && (showModal = false)}
  >
    <div class="modal" role="dialog" aria-modal="true" onclick={(e) => e.stopPropagation()}>
      <div class="modal-header">
        <h2 class="modal-title">{selectedDay} {t('monthsLong')[currentMonth]}</h2>
        <button class="modal-close" onclick={() => showModal = false} aria-label={t('calendarClose')}>X</button>
      </div>
      <div class="birthday-list">
        {#each birthdays[selectedDay] ?? [] as contact}
          <button
            class="birthday-item"
            onclick={() => { showModal = false; goto(`/contacts/${contact.contact_id}`); }}
          >
            <div class="birthday-avatar">{getInitials(contact)}</div>
            <div class="birthday-info">
              <div class="birthday-name">
                {contact.first_name || ''} {contact.middle_name?.String || contact.middle_name || ''} {contact.surname || ''}
              </div>
              <div class="birthday-age">{getAge(contact.birthdate, selectedDay)}</div>
            </div>
            <span class="birthday-arrow">></span>
          </button>
        {/each}
        {#if anniversaries[selectedDay]?.length}
          <h3 class="anniversary-heading">{t('calendarAnniversaries')}</h3>
          {#each anniversaries[selectedDay] as a}
            <button class="birthday-item" onclick={() => { showModal = false; goto(`/contacts/${a.contact_id}`); }}>
              <div class="birthday-avatar anniversary-avatar"><Heart size={16} aria-hidden="true" /></div>
              <div class="birthday-info">
                <div class="birthday-name">{t('calendarAnniversaryOf').replace('{name}', a.name).replace('{partner}', a.partner).replace('{years}', a.years === 1 ? t('partnershipYearsOne') : t('partnershipYearsMany').replace('{n}', a.years))}</div>
              </div>
              <span class="birthday-arrow">></span>
            </button>
          {/each}
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .anniversary-heading { font-size: 0.75rem; font-weight: 600; text-transform: uppercase; color: var(--text2); margin: 12px 0 4px; }
  .anniversary-avatar { display: flex; align-items: center; justify-content: center; }
  :global(.anniversary-mark) { color: #e0457b; }
  .calendar-page { padding-bottom: 40px; }

  .calendar-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 20px;
  }

  .calendar-title {
    font-size: 1.375rem;
    font-weight: 700;
  }

  .calendar-grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 4px;
    margin-bottom: 16px;
  }

  .calendar-grid.loading {
    opacity: 0.5;
    pointer-events: none;
    transition: opacity 0.15s;
  }

  .day-header {
    text-align: center;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--text2);
    padding: 8px 0;
    text-transform: uppercase;
  }

  .day-cell {
    aspect-ratio: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.15s;
    font-family: inherit;
    color: var(--text);
    gap: 4px;
  }

  .day-cell.empty {
    background: transparent;
    border-color: transparent;
    cursor: default;
  }

  .day-cell:hover:not(.empty):not(.has-birthday) {
    background: var(--surface2);
  }

  .day-cell.today {
    background: var(--accent-strong);
    color: white;
    border-color: var(--accent-strong);
  }

  .day-cell.has-birthday {
    border-color: var(--accent);
    background: rgba(10, 132, 255, 0.1);
  }

  .day-cell.has-birthday:hover {
    background: rgba(10, 132, 255, 0.2);
  }

  .day-number {
    font-size: 0.875rem;
    font-weight: 500;
  }

  .birthday-dots {
    display: flex;
    gap: 3px;
  }

  .dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--accent);
  }

  .today .dot {
    background: white;
  }

  .birthday-count {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 12px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    color: var(--text2);
    font-size: 0.875rem;
  }

  .modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.7);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 200;
    padding: 20px;
  }

  .modal {
    background: var(--surface);
    border-radius: 16px;
    border: 1px solid var(--border);
    width: 100%;
    max-width: 400px;
    overflow: hidden;
  }

  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 20px;
    border-bottom: 1px solid var(--border);
  }

  .modal-title {
    font-size: 1.125rem;
    font-weight: 600;
  }

  .modal-close {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: var(--surface2);
    border: none;
    color: var(--text2);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }

  .modal-close:hover {
    background: var(--border);
    color: var(--text);
  }

  .birthday-list {
    max-height: 300px;
    overflow-y: auto;
  }

  .birthday-item {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 12px 20px;
    background: transparent;
    border: none;
    border-bottom: 1px solid var(--border);
    cursor: pointer;
    text-align: left;
    font-family: inherit;
    color: var(--text);
    transition: background 0.15s;
  }

  .birthday-item:last-child {
    border-bottom: none;
  }

  .birthday-item:hover {
    background: var(--surface2);
  }

  .birthday-avatar {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--surface2);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 600;
    font-size: 0.875rem;
    color: var(--accent-text);
    flex-shrink: 0;
  }

  .birthday-info {
    flex: 1;
    min-width: 0;
  }

  .birthday-name {
    font-size: 0.9375rem;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .birthday-age {
    font-size: 0.8125rem;
    color: var(--text2);
  }

  .birthday-arrow {
    color: var(--text2);
    font-size: 1rem;
  }
</style>
