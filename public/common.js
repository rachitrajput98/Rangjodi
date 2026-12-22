import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { CONFIG } from './config.js';

export const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
export { CONFIG };
export const STATUSES = [['placed','Order placed'],['confirmed','Confirmed'],['preparing','Preparing your set'],
  ['packed','Packed'],['shipped','Shipped'],['delivered','Delivered'],['cancelled','Cancelled']];
export const statusLabel = s => (STATUSES.find(x => x[0] === s) || [0, s])[1];
export const SET_NAMES = { basic_exact: 'Basic: Exact match', basic_contrast: 'Basic: Contrast pair', bridal_premium: 'Bridal Premium' };
export const money = n => '₹' + Number(n).toLocaleString('en-IN');
export const fmtDate = d => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

// Tiny DOM helper. Text is always inserted as text, never as HTML.
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) { if (kid == null || kid === false) continue; e.append(kid.nodeType ? kid : document.createTextNode(String(kid))); }
  return e;
}

export async function getProfile() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return null;
  const { data } = await sb.from('profiles').select('*').eq('id', session.user.id).single();
  return { user: session.user, token: session.access_token, ...(data || {}) };
}

export function renderNav(profile, current) {
  const nav = document.getElementById('nav');
  nav.replaceChildren(...[
    h('a', { href: 'index.html', 'aria-current': current === 'shop' ? 'page' : null }, 'Shop'),
    profile && h('a', { href: 'account.html', 'aria-current': current === 'account' ? 'page' : null }, 'My orders'),
    profile && profile.role === 'admin' && h('a', { href: 'admin.html', 'aria-current': current === 'admin' ? 'page' : null }, 'Admin'),
    profile ? h('button', { class: 'link', onclick: async () => { await sb.auth.signOut(); location.href = 'index.html'; } }, 'Sign out')
            : h('a', { href: 'index.html#signin' }, 'Sign in')].filter(Boolean));
}

export function swatch(hex) { return h('span', { class: 'dot', style: `background:${/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#ccc'}` }); }
export function rings(pattern, hexMap) {
  return h('div', { class: 'stack', 'aria-hidden': 'true' },
    pattern.map(n => h('span', { class: 'ring', style: `border-color:${hexMap[n] || '#ccc'}` })));
}
export function timeline(events) {
  const list = [...(events || [])].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return h('ol', { class: 'tl' }, list.map(e => h('li', null,
    h('b', null, statusLabel(e.status)), ' ', h('span', { class: 'm small' }, fmtDate(e.created_at)),
    e.note && e.note !== statusLabel(e.status) && e.note !== 'Order placed' && h('div', null, e.note))));
}
