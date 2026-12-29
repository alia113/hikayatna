import { api } from './api.js?v6';
import { store } from './store.js?v6';
import * as screens from './screens.js?v6';
import { esc, toast } from './ui.js?v6';

const app = document.getElementById('app');
const tabbar = document.getElementById('tabbar');

export function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || '', param: parts[1] || '', query: new URLSearchParams(qs || '') };
}

export async function refresh() {
  if (!store.token) { store.session = null; return null; }
  try {
    store.session = await api.session(store.token);
    return store.session;
  } catch (e) {
    if (e.status === 401 || e.status === 404) { store.setToken(''); store.session = null; return null; }
    throw e;
  }
}

export function nav(hash) { location.hash = hash; }

function setTab(name) {
  const tabs = tabbar.querySelectorAll('a');
  let active = false;
  tabs.forEach((a) => {
    const on = a.dataset.tab === name;
    if (on) { a.setAttribute('aria-current', 'page'); active = true; }
    else a.removeAttribute('aria-current');
  });
  tabbar.hidden = !active;
}

const TABS = { '': 'home', home: 'home', family: 'family', timeline: 'timeline', settings: 'settings', book: 'book' };

async function route() {
  const { name, param, query } = parseHash();
  const key = name || 'home';

  if (key === 'elder') {
    const t = query.get('t') || store.elderToken;
    if (t) store.setElderToken(t);
    tabbar.hidden = true;
    app.innerHTML = '<div class="loading">…</div>';
    const out = await screens.elder({ param, query, token: t });
    app.innerHTML = out.html;
    if (out.after) out.after(app);
    window.scrollTo(0, 0);
    return;
  }

  setTab(TABS[key] || '');

  try {
    if (key === 'start') {
      tabbar.hidden = true;
      const out = await screens.start({ query });
      app.innerHTML = out.html;
      if (out.after) out.after(app);
      window.scrollTo(0, 0);
      return;
    }
    if (key === 'join') {
      tabbar.hidden = true;
      app.innerHTML = '<div class="loading">…</div>';
      const out = await screens.join({ query });
      app.innerHTML = out.html;
      if (out.after) out.after(app);
      return;
    }
    if (!store.token) {
      if (key === 'story' && query.get('code')) {
        const out = await screens.story({ param, query, session: null });
        app.innerHTML = out.html;
        if (out.after) out.after(app);
        return;
      }
      location.hash = '#/start';
      return;
    }
    const session = await refresh();
    if (!session) { location.hash = '#/start'; return; }
    const camel = key.replace(/-([a-z])/g, (m, c) => c.toUpperCase());
    const fn = screens[key] || screens[camel] || screens.home;
    const out = await fn({ session, param, query, refresh });
    app.innerHTML = out.html;
    if (out.after) out.after(app);
    window.scrollTo(0, 0);
  } catch (e) {
    app.innerHTML = '<div class="page"><div class="err">صار خطأ: ' + esc(e.message || e) +
      '</div><button onclick="location.reload()">جرّب تاني</button></div>';
  }
}

window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
