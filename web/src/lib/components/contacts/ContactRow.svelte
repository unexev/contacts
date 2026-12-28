<script>
  import { goto } from '$app/navigation';
  import { Ellipsis } from '@lucide/svelte';
  import { t } from '$lib/i18n.svelte.js';
  import { formatAge } from '$lib/date.js';
  import { hasActions, primaryPhone } from '$lib/contactActions.js';
  import Avatar from '$lib/components/Avatar.svelte';

  /** One contact in the list: opens the contact; the "more" button opens its quick actions. */
  let { contact, sortBy, menuOpen, onmore } = $props();

  let phone = $derived(primaryPhone(contact));
  let name = $derived([contact.first_name, contact.middle_name, contact.surname].filter(Boolean).join(' '));
</script>

<div class="list-item">
<button class="row-main" onclick={() => goto(`/contacts/${contact.contact_id}`)}>
  <Avatar {contact} size={44} />
    <div class="list-item-content">
      <div class="list-item-name">
        {contact.first_name || ''} {contact.middle_name || ''} {contact.surname || ''}
      </div>
      {#if contact.deceased}
        <div class="list-item-status deceased-status">{t('contactDeceased')}</div>
      {/if}
     {#if sortBy === 'age_oldest' || sortBy === 'age_youngest'}
       <div class="list-item-detail">
         {formatAge(contact.birthdate) || t('contactsAgeUnknown')}
       </div>
     {/if}
      {#if phone}
        <div class="list-item-detail">{phone}{contact.primary_phone_inactive ? ` · ${t('phoneNotInUse')}` : ''}</div>
      {/if}
  </div>
</button>
{#if hasActions(contact)}
  <button
    class="more-btn"
    aria-haspopup="menu"
    aria-expanded={menuOpen}
    aria-label={`${t('contactMore')}: ${name}`}
    onclick={onmore}
  >
    <Ellipsis size={20} />
  </button>
{/if}
</div>

<style>
  .list-item {
    width: 100%;
    text-align: left;
    font-family: inherit;
  }

  .row-main {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 0;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .more-btn {
    flex-shrink: 0;
    width: 44px;
    height: 44px;
    margin: -8px -8px -8px 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: none;
    border-radius: 10px;
    color: var(--text2);
    cursor: pointer;
  }

  .more-btn:hover { background: var(--border); }

  .more-btn[aria-expanded='true'] {
    color: var(--accent-text);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
  }

  .list-item-content {
    flex: 1;
    min-width: 0;
  }

  .list-item-name {
    font-size: 1rem;
    font-weight: 500;
    color: var(--text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

   .list-item-detail {
    font-size: 0.875rem;
    color: var(--text2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
   }

   .list-item-status { font-size: 0.75rem; color: var(--text2); }
   .deceased-status { color: var(--danger-text); }
</style>
