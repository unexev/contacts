<script module>
  /** The option shown as a group's current value (falls back to "all"). */
  export function currentLabel(group) {
    return group.options.find(([value]) => value === group.value)?.[1] ?? 'filterAll';
  }
</script>

<script>
  import { Check, ChevronDown } from '@lucide/svelte';
  import { t } from '$lib/i18n.svelte.js';
  import { parseAgeFilter } from '$lib/ageFilter.js';
  import SortOptions from './SortOptions.svelte';

  /**
   * Filters as a ruled list, one row per filter with its options opening beneath it.
   * Docked (wide screens) it is a permanent sidebar that also holds the sort.
   */
  let {
    sections, docked, sortBy, onsort, resultsLabel, activeFilters, onclear, onsetfilter,
    organizations, filterOrganization, filterOrganizationId, filterAge, onageend
  } = $props();

  let openGroup = $state(null);
  let orgQuery = $state('');
  const fold = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function toggleGroup(name) {
    openGroup = openGroup === name ? null : name;
  }
</script>

<div class="filter-panel" class:docked role="dialog" aria-label={t('filtersTitle')}>
  <div class="filter-header">
    <span class="filter-title">{t('filtersTitle')} <span class="filter-count" aria-live="polite">· {resultsLabel}</span></span>
    <button class="filter-clear" onclick={onclear} disabled={activeFilters === 0}>{t('filtersClear')}</button>
  </div>

  {#if docked}
    <section class="filter-section">
      <h3 class="filter-section-title">{t('sortTitle')}</h3>
      <div class="filter-list">
        <SortOptions {sortBy} onselect={onsort} />
      </div>
    </section>
  {/if}

  {#each sections as section (section.label)}
    <section class="filter-section">
      <h3 class="filter-section-title">{t(section.label)}</h3>
      <div class="filter-list">
        {#each section.groups as group (group.name)}
          {@const isOpen = openGroup === group.name}
          <div class="filter-row" class:open={isOpen}>
            <button
              class="filter-row-head"
              aria-expanded={isOpen}
              aria-controls="filter-options-{group.name}"
              onclick={() => toggleGroup(group.name)}
            >
              <span class="filter-row-label">{t(group.label)}</span>
              <span class="filter-row-value" class:applied={group.value !== ''}>{t(currentLabel(group))}</span>
              <ChevronDown size={16} class="filter-row-chevron" aria-hidden="true" />
            </button>
            {#if isOpen}
              <fieldset class="filter-options" id="filter-options-{group.name}">
                <legend class="sr-only">{t(group.label)}</legend>
                {#each group.options as [value, label]}
                  <label class="filter-option" class:selected={group.value === value}>
                    <input
                      type="radio"
                      name={group.name}
                      {value}
                      checked={group.value === value}
                      onchange={() => onsetfilter(group.name, value)}
                    />
                    <span>{t(label)}</span>
                    {#if group.value === value}<Check size={18} class="filter-check" aria-hidden="true" />{/if}
                  </label>
                {/each}
                {#if group.name === 'filterOrganization' && filterOrganization === 'specific'}
                  <input class="filter-search" type="search" placeholder={t('filterOrganizationSearch')} aria-label={t('filterOrganizationName')} bind:value={orgQuery} />
                  {#each organizations.filter(o => o.organization_id === filterOrganizationId || fold(o.name).includes(fold(orgQuery))) as o (o.organization_id)}
                    <label class="filter-option" class:selected={filterOrganizationId === o.organization_id}>
                      <input type="radio" name="filterOrganizationId" value={o.organization_id} checked={filterOrganizationId === o.organization_id} onchange={() => onsetfilter('filterOrganizationId', o.organization_id)} />
                      <span>{o.name}</span>
                      {#if filterOrganizationId === o.organization_id}<Check size={18} class="filter-check" aria-hidden="true" />{/if}
                    </label>
                  {/each}
                {/if}
                {#if group.name === 'filterAge' && group.value !== ''}
                  {@const bounds = parseAgeFilter(filterAge)}
                  <div class="age-range">
                    <label class="age-range-field">
                      <span>{t('filterAgeFrom')}</span>
                      <input type="text" inputmode="numeric" maxlength="3" placeholder="23" value={bounds.min ?? ''} oninput={(e) => onageend('min', e.currentTarget.value)} />
                    </label>
                    <label class="age-range-field">
                      <span>{t('filterAgeTo')}</span>
                      <input type="text" inputmode="numeric" maxlength="3" placeholder="24" value={bounds.max ?? ''} oninput={(e) => onageend('max', e.currentTarget.value)} />
                    </label>
                    <p class="age-range-hint">{t('filterAgeHint')}</p>
                  </div>
                {/if}
              </fieldset>
            {/if}
          </div>
        {/each}
      </div>
    </section>
  {/each}
</div>

<style>
  .filter-panel {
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

  .filter-panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px;
  }

  /* Wide screens: the filters are a permanent sidebar left of the list (full height under the top bar; the layout shifts the list to make room). */
  @media (min-width: 1100px) {
    .filter-panel.docked {
      position: fixed;
      top: 56px;
      bottom: 0;
      left: 0;
      right: auto;
      width: 340px;
      max-height: none;
      border-width: 0 1px 0 0;
      border-radius: 0;
      box-shadow: none;
    }
  }

  @media (max-width: 600px) {
    /* Bottom sheet above the tab bar, so the list keeps its full height. */
    .filter-panel {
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

  .filter-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
  }

  .filter-title {
    font-size: 1rem;
    font-weight: 600;
    color: var(--text);
  }

  .filter-clear {
    font-size: 0.8125rem;
    color: var(--accent-text);
    background: none;
    border: none;
    cursor: pointer;
  }

  .filter-count {
    font-weight: 400;
    color: var(--text2);
  }

  .filter-clear:disabled {
    color: var(--text2);
    cursor: default;
  }

  .filter-section + .filter-section { margin-top: 16px; }

  .filter-section-title {
    margin: 0 0 6px;
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.5px;
    text-transform: uppercase;
    color: var(--text2);
  }

  /* Ruled list: each filter is one row, its options open beneath it. */
  .filter-list {
    border: 1px solid var(--border);
    border-radius: 10px;
    overflow: hidden;
  }

  .filter-row + .filter-row { border-top: 1px solid var(--border); }

  .filter-row-head {
    width: 100%;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
    background: none;
    border: 0;
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .filter-row-head:hover { background: var(--surface2); }

  .filter-row-head:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--accent) 45%, transparent);
    outline-offset: -3px;
  }

  .filter-row-label {
    flex: 1;
    font-size: 0.9375rem;
  }

  .filter-row-value {
    font-size: 0.9375rem;
    color: var(--text2);
    text-align: right;
  }

  .filter-row-value.applied {
    color: var(--accent-text);
    font-weight: 600;
  }

  .filter-row :global(.filter-row-chevron) {
    flex-shrink: 0;
    color: var(--text2);
    transition: transform 180ms cubic-bezier(0.25, 1, 0.5, 1);
  }

  .filter-row.open :global(.filter-row-chevron) { transform: rotate(180deg); }

  .filter-options {
    margin: 0;
    padding: 0 0 4px;
    border: 0;
    min-width: 0;
    background: var(--surface2);
    border-top: 1px solid var(--border);
  }

  .filter-option {
    position: relative;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px 0 24px;
    font-size: 0.9375rem;
    color: var(--text);
    cursor: pointer;
  }

  .filter-option span { flex: 1; }
  .age-range { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; padding: 8px 12px 8px 24px; }
  .age-range-field { display: flex; flex-direction: column; gap: 4px; font-size: 0.8125rem; color: var(--text2); }
  .age-range-field input { min-height: 44px; padding: 0 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); color: var(--text); font-size: 1rem; }
  .filter-search { min-height: 44px; margin: 4px 0; padding: 0 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); color: var(--text); font-size: 1rem; }
  .age-range-hint { grid-column: 1 / -1; margin: 0; font-size: 0.75rem; color: var(--text2); }
  .filter-option:hover { background: color-mix(in srgb, var(--accent) 8%, var(--surface2)); }

  .filter-option.selected {
    color: var(--accent-text);
    font-weight: 600;
  }

  .filter-option :global(.filter-check) { color: var(--accent-text); flex-shrink: 0; }

  .filter-option input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .filter-option:has(input:focus-visible) {
    outline: 3px solid color-mix(in srgb, var(--accent) 45%, transparent);
    outline-offset: -3px;
  }

  @media (prefers-reduced-motion: reduce) {
    .filter-row :global(.filter-row-chevron) { transition: none; }
  }
</style>
