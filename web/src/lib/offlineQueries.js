import { loadResponse } from './offlineStore.js';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Answers a filtered contact list from the unfiltered pages saved earlier. Only the text search and
// the gender filter can be evaluated here; the rest of the filters need the server.
export async function offlineContactList(path) {
  const params = new URLSearchParams(path.split('?')[1] || '');
  const all = [];
  for (let offset = 0; ; offset += 100) {
    const raw = await loadResponse(`/api/contacts?limit=100&offset=${offset}`);
    if (!raw) break;
    const page = Array.isArray(raw?.data) ? raw.data : [];
    all.push(...page);
    if (page.length < 100 || all.length >= Number(raw?.total ?? all.length)) break;
  }
  if (all.length === 0) return undefined;
  let list = all;
  const search = norm(params.get('search')).trim();
  if (search && !/(age|edad|pareja|partner|compartio|shared):/.test(search)) {
    const parts = search.split('&').map((p) => p.trim()).filter(Boolean);
    list = list.filter((c) => {
      const name = norm([c.first_name, c.middle_name, c.surname].filter(Boolean).join(' '));
      return parts.every((p) => name.includes(p));
    });
  }
  const gender = params.get('gender');
  if (gender) list = list.filter((c) => c.gender === gender);
  const limit = Number(params.get('limit')) || 100;
  const offset = Number(params.get('offset')) || 0;
  return { data: list.slice(offset, offset + limit), total: list.length };
}
