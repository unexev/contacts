<script>
  import '../app.css';
  import { A, loadToken, logout } from '$lib/api.svelte.js';
  import { contacts } from '$lib/stores.svelte.js';
  import { t, restoreLocale } from '$lib/i18n.svelte.js';
  import { toast, showToast } from '$lib/toast.svelte.js';
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  import { ModeWatcher } from 'mode-watcher';
  import { onMount } from 'svelte';
  import { net } from '$lib/offline.svelte.js';
  import { warmOfflineData } from '$lib/offlineWarm.js';
  import { Users, CalendarDays, Settings } from '@lucide/svelte';

  let { children } = $props();

  // Restore the session before child routes run their access checks.
  loadToken();
  restoreLocale();

  // The link in the confirmation email lands here with ?email_verified=ok|invalid|error.
  // It is read before any page runs, because the landing page redirects signed-in
  // users and would drop it, and it is removed so a reload does not repeat the notice.
  const verifyKeys = { ok: 'emailVerifiedOk', invalid: 'emailVerifiedInvalid', error: 'emailVerifiedError' };
  let verifyResult = null;
  try {
    const url = new URL(window.location.href);
    const value = url.searchParams.get('email_verified');
    if (value in verifyKeys) verifyResult = value;
    if (value !== null) {
      url.searchParams.delete('email_verified');
      history.replaceState(history.state, '', url);
    }
  } catch {}

  onMount(() => {
    if (verifyResult) showToast(t(verifyKeys[verifyResult]), 6000);
    if (A.token) warmOfflineData();
    const onOnline = () => { if (A.token) warmOfflineData(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  });

  let navItems = $derived([
    { href: '/contacts', label: t('navContacts'), icon: Users },
    { href: '/calendar', label: t('navCalendar'), icon: CalendarDays },
    { href: '/config', label: t('navConfig'), icon: Settings }
  ]);

  const bareRoutes = ['/', '/login', '/register', '/offline'];
  let currentPath = $derived($page.url.pathname);
  let showNav = $derived(A.token && !bareRoutes.includes(currentPath));
  let contactCount = $derived(contacts.value.length);

  function handleLogout() {
    logout();
    goto('/');
  }
</script>

<ModeWatcher themeColors={{ dark: '#000000', light: '#f2f2f7' }} />

{#if net.offline && A.token}
  <div class="offline-banner" role="status">{t('offlineBanner')}</div>
{/if}

{#if showNav}
  <nav class="topnav">
    <div class="topnav-inner">
      <a href="/contacts" class="topnav-logo">{t('appName')}</a>
      <div class="topnav-links">
        {#each navItems as item}
          <a
            href={item.href}
            class="topnav-link"
            class:active={currentPath.startsWith(item.href)}
          >
            {item.label}
            {#if item.href === '/contacts' && contactCount > 0}
              <span class="badge">{contactCount}</span>
            {/if}
          </a>
        {/each}
      </div>
    </div>
  </nav>

  <nav class="tabbar" aria-label="Main">
    {#each navItems as item}
      {@const Icon = item.icon}
      <a
        href={item.href}
        class="tab"
        class:active={currentPath.startsWith(item.href)}
        aria-current={currentPath.startsWith(item.href) ? 'page' : undefined}
      >
        <Icon size={22} aria-hidden="true" />
        <span>{item.label}</span>
        {#if item.href === '/contacts' && contactCount > 0}
          <span class="tab-badge">{contactCount}</span>
        {/if}
      </a>
    {/each}
  </nav>
{/if}

{#if toast.message}
  <div class="toast" role="status">{toast.message}</div>
{/if}

<main class:has-nav={showNav} class:full={currentPath === '/' || currentPath === '/offline'} class:contacts-wide={currentPath === '/contacts'}>
  {@render children()}
</main>

<style>
  .offline-banner { position: sticky; top: 0; z-index: 60; padding: 8px 16px; text-align: center; font-size: 0.8125rem; font-weight: 500; background: var(--surface2); color: var(--text); border-bottom: 1px solid var(--border); }
  .topnav {
    display: none;
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 56px;
     background: color-mix(in srgb, var(--surface) 88%, transparent);
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);
    border-bottom: 1px solid var(--border);
    z-index: 100;
    align-items: center;
  }

  .topnav-inner {
    width: 100%;
    max-width: 720px;
    margin: 0 auto;
    padding: 0 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .topnav-logo {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--text);
    text-decoration: none;
    letter-spacing: -0.3px;
  }

  .topnav-logo:hover { text-decoration: none; }

  .topnav-links {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .topnav-link {
    padding: 6px 14px;
    border-radius: 8px;
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--text2);
    text-decoration: none;
    transition: all 0.15s;
  }

  .topnav-link:hover {
    color: var(--text);
    background: var(--surface);
    text-decoration: none;
  }

  .topnav-link.active {
    color: var(--accent-text);
    background: rgba(10, 132, 255, 0.1);
  }

  .badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 18px;
    padding: 0 5px;
    margin-left: 6px;
    background: var(--accent-strong);
    color: white;
    border-radius: 9px;
    font-size: 0.6875rem;
    font-weight: 600;
  }

  .tabbar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 100;
    display: flex;
    padding-bottom: env(safe-area-inset-bottom);
    background: color-mix(in srgb, var(--surface) 92%, transparent);
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);
    border-top: 1px solid var(--border);
  }

  .tab {
    position: relative;
    flex: 1;
    min-height: 56px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    font-size: 0.6875rem;
    font-weight: 500;
    color: var(--text2);
    text-decoration: none;
  }

  .tab:hover { text-decoration: none; }

  /* Long labels (large text sizes) truncate instead of colliding with neighbours. */
  .tab > span:not(.tab-badge) {
    max-width: 100%;
    padding: 0 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tab.active { color: var(--accent-text); }

  .tab-badge {
    position: absolute;
    top: 6px;
    left: calc(50% + 6px);
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--accent-strong);
    color: white;
    border-radius: 8px;
    font-size: 0.625rem;
    font-weight: 600;
  }

  @media (min-width: 601px) {
    .topnav { display: flex; }

    .tabbar { display: none; }

    .topnav-inner { padding: 0 20px; }
  }

  main {
    padding: 20px;
    max-width: 720px;
    margin: 0 auto;
  }

  main.has-nav {
    padding-bottom: calc(76px + env(safe-area-inset-bottom));
  }

  @media (min-width: 601px) {
    main.has-nav {
      padding-top: 76px;
      padding-bottom: 20px;
    }
  }

  /* Contact list on wide screens: starts after the 340px filter sidebar (see contacts page), centred in the rest. */
  @media (min-width: 1100px) {
    main.contacts-wide {
      max-width: 960px;
      margin-left: calc(340px + max(0px, (100vw - 340px - 960px) / 2));
      margin-right: 0;
    }
  }

  main.full {
    max-width: none;
    padding: 0;
  }
</style>
