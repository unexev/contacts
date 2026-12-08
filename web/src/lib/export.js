import { api, apiRaw } from '$lib/api.svelte.js';
import { clearCache } from '$lib/cache.svelte.js';
import { EXPORT_FORMATS } from '$lib/contactFormats.js';

// Downloads the user's data in one of EXPORT_FORMATS. `query` holds the same filters as
// the contact list (without paging); empty exports everything.
export async function downloadExport(query = '', format = 'json') {
  const target = EXPORT_FORMATS[format];
  const doc = await apiRaw(`/api/export${query ? `?${query}` : ''}`);
  const text = target.build(doc);
  const name = `contacts-${target.suffix}-${new Date().toISOString().slice(0, 10)}.${target.ext}`;
  // The desktop webview does not honour blob downloads: ask for a path and write the file natively.
  if (typeof window !== 'undefined' && window.__TAURI_INTERNALS__) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({ defaultPath: name, filters: [{ name: target.ext.toUpperCase(), extensions: [target.ext] }] });
    if (!path) return 0;
    await writeTextFile(path, text);
    return doc?.data?.contacts?.length ?? 0;
  }
  const blob = new Blob([text], { type: `${target.mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return doc?.data?.contacts?.length ?? 0;
}

// Reads a file written by downloadExport and merges it into the account.
// Throws a SyntaxError for a file that is not JSON; API errors keep their status.
export async function importFile(file) {
  const doc = JSON.parse(await file.text());
  const result = await api('/api/import', { method: 'POST', body: doc });
  clearCache();
  return result?.contacts ?? { created: 0, updated: 0, skipped: 0 };
}
