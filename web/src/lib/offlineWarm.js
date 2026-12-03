import { api, apiAll } from './api.svelte.js';
import { net } from './offline.svelte.js';

const STAMP_KEY = 'offline_warmed_at';
const EVERY_MS = 10 * 60 * 1000;
let running = false;

function recentlyWarmed() {
  try { return Date.now() - Number(localStorage.getItem(STAMP_KEY) || 0) < EVERY_MS; } catch { return false; }
}

async function quiet(fn) {
  try { return await fn(); } catch { return undefined; }
}

// Walks the screens' read endpoints while online so they can be answered later without a connection:
// the lists the forms need, every contact and the birthdays of this and next month.
export async function warmOfflineData({ force = false } = {}) {
  if (running || net.offline || (!force && recentlyWarmed())) return;
  running = true;
  try {
    await Promise.all([
      quiet(() => api('/api/auth/me')),
      quiet(() => api('/api/marital-statuses')),
      quiet(() => api('/api/organizations')),
      quiet(() => api('/api/organizations/achievements')),
      quiet(() => api('/api/relationship-types')),
      quiet(() => api('/api/contacts?limit=100'))
    ]);
    const list = await apiAll('/api/contacts');
    const queue = list.map((c) => c.contact_id).filter(Boolean);
    const worker = async () => {
      while (queue.length && !net.offline) await quiet(() => api(`/api/contacts/${queue.shift()}`));
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    const now = new Date();
    for (let i = 0; i < 2; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      await quiet(() => apiAll(`/api/birthdays?month=${d.getMonth() + 1}&year=${d.getFullYear()}`));
    }
    if (!net.offline) { try { localStorage.setItem(STAMP_KEY, String(Date.now())); } catch {} }
  } catch {
    // Offline or logged out half way: the next start tries again.
  } finally {
    running = false;
  }
}
