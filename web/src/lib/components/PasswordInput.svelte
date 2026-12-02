<script>
  import { Eye, EyeOff } from '@lucide/svelte';
  import { t } from '$lib/i18n.svelte.js';

  let { value = $bindable(''), id, autocomplete, required = false, minlength, placeholder } = $props();
  let visible = $state(false);
</script>

<div class="password-field">
  <input
    {id}
    class="input"
    type={visible ? 'text' : 'password'}
    bind:value
    {autocomplete}
    {required}
    {minlength}
    {placeholder}
  />
  <button
    type="button"
    class="password-toggle"
    onclick={() => (visible = !visible)}
    aria-label={visible ? t('passwordHide') : t('passwordShow')}
    aria-pressed={visible}
  >
    {#if visible}<EyeOff size={18} />{:else}<Eye size={18} />{/if}
  </button>
</div>

<style>
  .password-field { position: relative; }
  .password-field .input { padding-right: 48px; }
  .password-toggle {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 44px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 0;
    background: transparent;
    color: var(--text2);
    cursor: pointer;
    border-radius: 0 8px 8px 0;
  }
  .password-toggle:hover { color: var(--text); }
  .password-toggle:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
</style>
