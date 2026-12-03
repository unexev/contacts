// Connection state shared by the UI. `offline` flips on when the browser says so or when a request
// could not reach the server, and back off as soon as one gets through.
const state = $state({ offline: typeof navigator !== 'undefined' && navigator.onLine === false });

export const net = {
  get offline() { return state.offline; },
  set offline(v) { state.offline = v; }
};

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => { state.offline = true; });
  window.addEventListener('online', () => { state.offline = false; });
}
