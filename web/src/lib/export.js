import { apiRaw } from '$lib/api.svelte.js';

// Downloads the user's data as a JSON file. `query` holds the same filters as
// the contact list (without paging); empty exports everything.
export async function downloadExport(query = '') {
  const doc = await apiRaw(`/api/export${query ? `?${query}` : ''}`);
  const text = JSON.stringify(doc, null, 2);
  const name = `contacts-export-${new Date().toISOString().slice(0, 10)}.json`;
  // The desktop webview does not honour blob downloads: ask for a path and write the file natively.
  if (typeof window !== 'undefined' && window.__TAURI_INTERNALS__) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({ defaultPath: name, filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!path) return 0;
    await writeTextFile(path, text);
    return doc?.data?.contacts?.length ?? 0;
}
