<script>
  import { Search, X } from '@lucide/svelte';
  import { t } from '$lib/i18n.svelte.js';

  /**
   * Contacts search field. Typing an organization's name offers it as a suggestion; picking it
   * shows a chip inside the field that scopes the search (Backspace on an empty field removes it).
   */
  let {
    value, organizations, orgChip, oninput, onclear, onpick, onremoveorg,
    height = $bindable(66)
  } = $props();

  let input = $state(null);
  let chipWidth = $state(0);
  let focused = $state(false);
  let active = $state(-1);
  const fold = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  let suggestions = $derived.by(() => {
    const q = fold(value);
    if (orgChip || q.length < 2) return [];
    return organizations.filter(o => fold(o.name).includes(q)).slice(0, 5);
  });
  let showSuggestions = $derived(focused && suggestions.length > 0);

  export function focus() {
    input?.focus();
  }

  function pick(o) {
    active = -1;
    onpick(o);
    input?.focus();
  }

  function onkeydown(e) {
    if (e.key === 'Escape' && value) { e.stopPropagation(); onclear(); return; }
    if (e.key === 'Backspace' && orgChip && !value) { onremoveorg(); return; }
    if (!showSuggestions) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = suggestions.length;
      active = e.key === 'ArrowDown' ? (active + 1) % n : (active - 1 + n) % n;
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      pick(suggestions[active]);
    }
  }
</script>

<div class="search-bar" bind:clientHeight={height}>
  <Search class="search-icon" size={18} />
  {#if orgChip}
    <span class="org-chip" bind:clientWidth={chipWidth}>
      <span class="org-chip-text">{orgChip}</span>
      <button class="org-chip-remove" onclick={onremoveorg} aria-label="{t('filterRemove')}: {t('filterOrganization')} {orgChip}">
        <X size={14} aria-hidden="true" />
      </button>
    </span>
  {/if}
  <input
    class="input"
    style:padding-left={orgChip ? `${chipWidth + 48}px` : null}
    role="combobox"
    aria-expanded={showSuggestions}
    aria-controls="org-suggestions"
    aria-autocomplete="list"
    aria-activedescendant={showSuggestions && active >= 0 ? `org-sug-${active}` : undefined}
    onfocus={() => (focused = true)}
    onblur={() => (focused = false)}
    type="search"
    bind:this={input}
    placeholder={t('contactsSearch')}
    aria-label={t('contactsSearch')}
    aria-describedby="search-hint"
    autocomplete="off"
    spellcheck="false"
    {value}
    oninput={(e) => { active = -1; oninput(e.target.value); }}
    {onkeydown}
  />
  {#if showSuggestions}
    <ul id="org-suggestions" class="org-suggestions" role="listbox" aria-label={t('filterOrganization')}>
      {#each suggestions as o, i (o.organization_id)}
        <!-- mousedown keeps focus in the input; keyboard picks via the input's arrows/Enter -->
        <li id="org-sug-{i}" role="option" aria-selected={i === active} class:active={i === active}
          onmousedown={(e) => { e.preventDefault(); pick(o); }}>
          <span class="org-sug-label">{t('filterOrganization')}</span> {o.name}
        </li>
      {/each}
    </ul>
  {/if}
  <span id="search-hint" class="sr-only">{t('contactsSearchHint')}</span>
  {#if value}
    <button class="search-clear" onclick={onclear} title={t('contactsSearchClear')} aria-label={t('contactsSearchClear')}>
      <X size={16} aria-hidden="true" />
    </button>
  {/if}
</div>

<style>
  .org-chip {
    position: absolute;
    left: 40px;
    top: 50%;
    transform: translateY(-50%);
    max-width: 50%;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding-left: 10px;
    border-radius: 999px;
    background: var(--accent-subtle, var(--surface2));
    color: var(--accent-text);
    font-size: 0.8125rem;
    font-weight: 600;
    z-index: 1;
  }

  .org-chip-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .org-chip-remove {
    width: 28px;
    height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: transparent;
    color: inherit;
    cursor: pointer;
    border-radius: 999px;
  }

  .org-suggestions {
    position: absolute;
    left: 0;
    right: 0;
    top: calc(100% - 4px);
    z-index: 130;
    margin: 0;
    padding: 4px 0;
    list-style: none;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);
  }

  .org-suggestions li {
    padding: 10px 16px;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    color: var(--text);
  }

  .org-suggestions li:hover,
  .org-suggestions li.active { background: var(--surface2); }

  .org-sug-label { font-size: 0.75rem; color: var(--text2); }

  :global(.search-icon) {
    position: absolute;
    left: 14px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--text2);
    pointer-events: none;
  }
</style>
