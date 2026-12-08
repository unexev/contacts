<script>
  import { downloadExport } from '$lib/export.js';
  import { t } from '$lib/i18n.svelte.js';
  import { showToast } from '$lib/toast.svelte.js';

  const OPTIONS = [
    { value: 'vcard', label: 'exportFormatVcard', hint: 'exportHintVcard' },
    { value: 'google', label: 'exportFormatGoogle', hint: 'exportHintGoogle' },
    { value: 'outlook', label: 'exportFormatOutlook', hint: 'exportHintOutlook' },
    { value: 'json', label: 'exportFormatJson', hint: 'accountExportText' }
  ];

  let format = $state('vcard');
  let exporting = $state(false);
  let hint = $derived(OPTIONS.find((o) => o.value === format).hint);

  async function handleExport() {
    exporting = true;
    try {
      const count = await downloadExport('', format);
      showToast(t('exportDone').replace('{count}', count));
    } catch {
      showToast(t('exportFailed'));
    } finally {
      exporting = false;
    }
  }
</script>

<div class="export-controls">
  <label class="form-label" for="export-format">{t('exportFormatLabel')}</label>
  <select id="export-format" class="select" bind:value={format} aria-describedby="export-hint">
    {#each OPTIONS as option}
      <option value={option.value}>{t(option.label)}</option>
    {/each}
  </select>
  <p class="export-hint" id="export-hint">{t(hint)}</p>
  <button class="btn btn-secondary btn-full" type="button" onclick={handleExport} disabled={exporting} aria-busy={exporting}>
    {exporting ? '...' : t('accountExportAction')}
  </button>
</div>

<style>
  .export-controls { display: flex; flex-direction: column; gap: 8px; width: 100%; }
  .export-hint { margin: 0; color: var(--text2); font-size: 0.8125rem; }
</style>
