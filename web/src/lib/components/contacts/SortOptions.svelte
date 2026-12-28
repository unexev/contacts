<script>
  import { Check } from '@lucide/svelte';
  import { t } from '$lib/i18n.svelte.js';

  const SORT_OPTIONS = [
    { value: 'firstname_az', key: 'sortFirstName' },
    { value: 'surname_az', key: 'sortSurname' },
    { value: 'age_oldest', key: 'sortAgeOldest' },
    { value: 'age_youngest', key: 'sortAgeYoungest' },
    { value: 'recent_newest', key: 'sortRecentNewest' },
    { value: 'recent_oldest', key: 'sortRecentOldest' }
  ];

  /** One button per sort order; the current one is marked. */
  let { sortBy, onselect } = $props();
</script>

{#each SORT_OPTIONS as opt}
  <button class="sort-option" class:active={sortBy === opt.value} onclick={() => onselect(opt.value)}>
    <span>{t(opt.key)}</span>
    {#if sortBy === opt.value}
      <Check size={18} class="sort-check" />
    {/if}
  </button>
{/each}

<style>
  .sort-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 14px 16px;
    background: transparent;
    border: none;
    border-bottom: 1px solid var(--border);
    color: var(--text);
    font-size: 0.9375rem;
    cursor: pointer;
    text-align: left;
    font-family: inherit;
    transition: background 0.15s;
  }

  .sort-option:last-child {
    border-bottom: none;
  }

  .sort-option:hover {
    background: var(--surface2);
  }

  .sort-option.active {
    color: var(--accent-text);
  }

  :global(.sort-check) {
    color: var(--accent-text);
  }
</style>
