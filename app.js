import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
const $app = document.getElementById('app');
const $modal = document.getElementById('modal');

// ---------- utilidades ----------
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toAuthEmail = id => { const v = id.trim().toLowerCase(); return v.includes('@') ? v : `${v}@users.tasqueiros.app`; };
const errMsg = e => {
  const m = e?.message ?? String(e);
  if (m.includes('Invalid login')) return 'Utilizador ou palavra-passe errados.';
  if (m.includes('already registered')) return 'Esse utilizador já existe.';
  if (m.includes('Database error saving new user')) return 'Convite expirado ou cancelado, ou nome já em uso.';
  return m;
};
const fmtDate = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' }); };
const shortDate = iso => iso.split('-').reverse().join('/');
const toIso = v => {
  const m = v.trim().match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isNaN(new Date(iso).getTime()) ? null : iso;
};
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let toastT;
const toast = msg => { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); };
const APP_VERSION = 26; // sobe sempre junto com CACHE em sw.js
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

const ICONS = {
  tasqueiros: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M2 6v4M3.5 6v4M2.75 10v8M22 6c-1.4.8-2 2.6-2 5h2v7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  agenda: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  inicio: '<path d="M3 11 12 4l9 7M5.5 9.5V20h13V9.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  jantares: '<path d="M7 2v9M4 2v5a3 3 0 0 0 6 0V2M7 11v11M17 2c-2 1-3 4-3 7h3v13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  votacoes: '<path d="M4 20h16M7 16V9m5 7V4m5 12v-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  mapa: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="9.5" r="2.5" fill="currentColor"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  grupo: '<circle cx="9" cy="8" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
const TABS = [
  ['inicio', 'Início', 'Os Tasqueiros'],
  ['jantares', 'Jantares', 'Jantares e presenças'],
  ['votacoes', 'Votações', 'Votações'],
  ['agenda', 'Agenda', 'Agenda dos jantares'],
  ['mapa', 'Mapa', 'Mapa das tascas'],
  ['tasqueiros', 'Tasqueiros', 'Os tasqueiros'],
  ['grupo', 'Grupo', 'Grupo'],
];

// ---------- estado ----------
const S = { session: null, profile: null, tab: 'inicio', members: [], roster: [], map: null, year: null };
const TAB_IDS = TABS.map(t => t[0]).concat('chat');
{ const q = new URLSearchParams(location.search).get('tab');
  if (q && TAB_IDS.includes(q)) { S.tab = q; history.replaceState(null, '', location.pathname + location.hash); } }
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => {
  if (ev.data?.type === 'goto' && TAB_IDS.includes(ev.data.tab) && S.session && S.profile) { S.tab = ev.data.tab; renderShell(); }
});
const inviteToken = () => location.hash.match(/^#signup\/([0-9a-f-]{36})$/i)?.[1] ?? null;

async function loadProfile() {
  if (!S.session) { S.profile = null; return; }
  const { data } = await sb.from('profiles').select('id, username, is_admin, avatar_url').eq('id', S.session.user.id).single();
  S.profile = data ?? null;
}
async function loadMembers() {
  const { data } = await sb.from('profiles').select('id, username, is_admin, avatar_url').order('username');
  S.members = data ?? [];
}
async function loadRoster() {
  const { data } = await sb.from('members').select('id, name, user_id, founder, fav_starter, fav_soup, fav_main, fav_dessert, fav_drink').order('name');
  S.roster = data ?? [];
}
// 🏆 por ano: quem tem mais presenças (empates contam) e quem combinou o Tasco do ano vencedor
async function loadTrophies(dinners, att) {
  const { data } = await sb.from('polls').select('year, winner_option_id, poll_options!poll_id(id, dinner_id)')
    .eq('kind', 'tasco_do_ano').not('winner_option_id', 'is', null);
  const byYear = {};
  const yearOf = new Map(dinners.map(d => [d.id, d.dinner_date.slice(0, 4)]));
  const counts = {};
  for (const a of att) { const y = yearOf.get(a.dinner_id); if (!y) continue; (counts[y] ??= {})[a.member_id] = (counts[y][a.member_id] ?? 0) + 1; }
  for (const [y, c] of Object.entries(counts)) {
    const top = Math.max(...Object.values(c));
    for (const [mid, n] of Object.entries(c)) if (n === top) (byYear[y] ??= {})[mid] = ['Tasqueiro do ano'];
  }
  for (const p of data ?? []) {
    const opt = p.poll_options.find(o => o.id === p.winner_option_id);
    const org = dinners.find(d => d.id === opt?.dinner_id)?.organizer_id;
    if (org) ((byYear[String(p.year)] ??= {})[org] ??= []).push('Tasco do ano');
  }
  return byYear; // { '2026': { memberId: ['Tasqueiro do ano', 'Tasco do ano'] } }
}
// Foto de perfil (ou iniciais, se não houver)
const safeImg = u => typeof u === 'string' && u.startsWith('https://') ? u : null;
function avatar(url, name, size = 32) {
  const u = safeImg(url);
  const ini = String(name ?? '?').replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  return `<span class="av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * .4)}px">${u ? `<img src="${esc(u)}" alt="" loading="lazy">` : esc(ini)}</span>`;
}
const memberAvatar = (m, size) => avatar(S.members.find(p => p.id === m?.user_id)?.avatar_url, m?.name, size);

// Ecrã para posicionar a foto no círculo: arrastar, zoom com barra, dois dedos ou roda do rato.
// Devolve um JPEG 256x256 do que está dentro do círculo, ou null se cancelar.
function cropPhoto(file) {
  return new Promise(resolve => {
    const src = URL.createObjectURL(file);
    const V = 260; // tamanho do círculo em px
    let base = 1, zoom = 1, x = 0, y = 0, w = 0, h = 0;
    openModal(`
      <h1>Ajustar foto</h1>
      <p class="small" style="margin:-8px 0 14px">Arrasta para mover. Usa a barra ou dois dedos para aproximar.</p>
      <div class="crop" id="crop" style="width:${V}px;height:${V}px"><img id="cimg" alt="" draggable="false"></div>
      <label style="margin:16px 0">Zoom<input type="range" id="czoom" min="1" max="4" step="0.01" value="1" style="padding:0"></label>
      <button class="btn" id="cok">Usar esta foto</button>
      <button type="button" class="btn ghost" id="ccancel">Cancelar</button>`, f => {
      const box = f.querySelector('#crop'), img = f.querySelector('#cimg'), zr = f.querySelector('#czoom');
      const sc = () => base * zoom;
      const clamp = () => {
        x = Math.min(0, Math.max(V - w * sc(), x));
        y = Math.min(0, Math.max(V - h * sc(), y));
        img.style.transform = `translate(${x}px, ${y}px) scale(${sc()})`;
      };
      const setZoom = (z, cx = V / 2, cy = V / 2) => {
        z = Math.min(4, Math.max(1, z));
        const k = z / zoom; x = cx - (cx - x) * k; y = cy - (cy - y) * k; zoom = z; zr.value = z; clamp();
      };
      img.onload = () => {
        w = img.naturalWidth; h = img.naturalHeight; base = Math.max(V / w, V / h);
        x = (V - w * base) / 2; y = (V - h * base) / 2; clamp();
      };
      img.src = src;
      const pts = new Map(); let last = null, pinch = null;
      box.addEventListener('pointerdown', ev => { box.setPointerCapture(ev.pointerId); pts.set(ev.pointerId, ev); last = ev; });
      box.addEventListener('pointermove', ev => {
        if (!pts.has(ev.pointerId)) return;
        pts.set(ev.pointerId, ev);
        if (pts.size === 2) {
          const [a, b] = [...pts.values()];
          const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          const r = box.getBoundingClientRect();
          if (pinch) setZoom(pinch.z * d / pinch.d, (a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top);
          else pinch = { d, z: zoom };
        } else if (last) { x += ev.clientX - last.clientX; y += ev.clientY - last.clientY; clamp(); last = ev; }
      });
      const up = ev => { pts.delete(ev.pointerId); pinch = null; last = pts.size ? [...pts.values()][0] : null; };
      box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
      box.addEventListener('wheel', ev => { ev.preventDefault(); const r = box.getBoundingClientRect(); setZoom(zoom * (ev.deltaY < 0 ? 1.08 : 1 / 1.08), ev.clientX - r.left, ev.clientY - r.top); }, { passive: false });
      zr.oninput = () => setZoom(+zr.value);
      const finish = v => { URL.revokeObjectURL(src); closeModal(); resolve(v); };
      f.querySelector('#ccancel').onclick = () => finish(null);
      f.onsubmit = e => {
        e.preventDefault();
        const c = document.createElement('canvas'); c.width = c.height = 256;
        const k = sc();
        c.getContext('2d').drawImage(img, -x / k, -y / k, V / k, V / k, 0, 0, 256, 256);
        c.toBlob(b => finish(b), 'image/jpeg', .85);
      };
    });
    $modal.addEventListener('close', () => resolve(null), { once: true });
  });
}

// Foto de jantar: reduz para no máximo 1600 px no lado maior e envia (só admins)
async function uploadDinnerPhoto(dinnerId, file) {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('formato de imagem não suportado')); i.src = src; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .82));
    const path = `${dinnerId}/${Date.now()}.jpg`;
    const { error } = await sb.storage.from('dinner-photos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (error) throw error;
    const url = sb.storage.from('dinner-photos').getPublicUrl(path).data.publicUrl;
    const { error: e2 } = await sb.from('dinner_photos').insert({ dinner_id: dinnerId, path, url, created_by: S.profile.id });
    if (e2) { await sb.storage.from('dinner-photos').remove([path]); throw e2; }
  } finally { URL.revokeObjectURL(src); }
}

// Envia a foto já recortada para o Supabase Storage
async function uploadAvatar(blob) {
  const path = `${S.profile.id}/avatar.jpg`;
  const { error } = await sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '60' });
  if (error) throw error;
  const pub = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl + `?v=${Date.now()}`;
  const { error: e2 } = await sb.rpc('set_my_avatar', { p_url: pub });
  if (e2) throw e2;
  S.profile.avatar_url = pub;
}

const founderTag = m => m?.founder ? '<span title="Fundador">⚜️</span>' : '';
const trophyTag = list => list?.length ? `<span title="${esc(list.join(' e '))}">${'🏆'.repeat(list.length)}</span> ` : '';

const myMember = () => S.roster.find(m => m.user_id === S.profile?.id);
const nameOf = id => S.members.find(m => m.id === id)?.username ?? 'Alguém';

// ---------- entrada ----------
function renderLogin(error = '') {
  $app.innerHTML = `
  <div class="auth">
    <div class="auth-head"><img src="icons/icon-192.png" alt=""><h1>Os Tasqueiros</h1><p>Um jantar por mês, desde sempre.</p></div>
    <form class="card" id="f">
      ${error ? `<p class="err">${esc(error)}</p>` : ''}
      <label>Email ou nome de utilizador<input name="u" autocomplete="username" autocapitalize="none" autocorrect="off" required></label>
      <label>Palavra-passe<input name="p" type="password" autocomplete="current-password" required></label>
      <button class="btn">Entrar</button>
      <p class="small" style="text-align:center;margin:16px 0 0">Ainda não tens conta? Pede um link de convite a um admin do grupo.</p>
    </form>
  </div>`;
  document.getElementById('f').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target); const btn = e.target.querySelector('button');
    btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: toAuthEmail(fd.get('u')), password: fd.get('p') });
    btn.disabled = false;
    if (error) renderLogin(errMsg(error));
  };
}

async function renderSignup(token, error = '') {
  $app.innerHTML = `<div class="auth"><div class="auth-head"><h1>Bem-vindo à tasca</h1><p>Foste convidado para Os Tasqueiros.</p></div><div class="card" id="c"><div class="spinner" style="margin:auto;border-color:#ddd;border-top-color:var(--wine)"></div></div></div>`;
  const { data: ok } = await sb.rpc('check_invite', { p_token: token });
  const c = document.getElementById('c');
  if (!ok) {
    c.innerHTML = `<p class="err">Este convite expirou ou foi cancelado. Pede um novo a um admin.</p><button class="btn ghost" id="back">Ir para o login</button>`;
    document.getElementById('back').onclick = () => { history.replaceState(null, '', location.pathname); renderLogin(); };
    return;
  }
  c.outerHTML = `
    <form class="card" id="f">
      ${error ? `<p class="err">${esc(error)}</p>` : ''}
      <label>Email ou nome de utilizador<input name="u" autocomplete="username" autocapitalize="none" autocorrect="off" required></label>
      <label>Palavra-passe<input name="p" type="password" autocomplete="new-password" required></label>
      <label>Repetir palavra-passe<input name="p2" type="password" autocomplete="new-password" required></label>
      <button class="btn">Criar conta</button>
      <button type="button" class="btn ghost" id="back">Já tenho conta</button>
    </form>`;
  document.getElementById('back').onclick = () => { history.replaceState(null, '', location.pathname); renderLogin(); };
  document.getElementById('f').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = fd.get('u').trim(), p = fd.get('p');
    let err = '';
    if (name.length < 3) err = 'O utilizador precisa de pelo menos 3 caracteres.';
    else if (!/^[\w.@+-]+$/.test(name)) err = 'Usa só letras, números e . _ - @';
    else if (p.length < 6) err = 'A palavra-passe precisa de pelo menos 6 caracteres.';
    else if (p !== fd.get('p2')) err = 'As palavras-passe não coincidem.';
    if (err) return renderSignup(token, err);
    e.target.querySelector('.btn').disabled = true;
    const { error } = await sb.auth.signUp({ email: toAuthEmail(name), password: p, options: { data: { username: name, invite_token: token } } });
    if (error) return renderSignup(token, errMsg(error));
    history.replaceState(null, '', location.pathname);
  };
}

// ---------- estrutura ----------
function renderShell() {
  const [, , title] = TABS.find(t => t[0] === S.tab) ?? ['chat', 'Chat', 'Chat do grupo'];
  startChatWatch();
  $app.innerHTML = `
    <header class="top"><div class="toprow"><div><h1>${esc(title)}</h1><div class="sub" id="sub"></div></div>
      <button class="chatbtn ${S.tab === 'chat' ? 'on' : ''}" id="chatbtn" aria-label="Chat do grupo"><svg viewBox="0 0 24 24">${ICONS.chat}</svg><span class="badge" id="chatbadge" hidden></span></button></div></header>
    <main id="main" class="${S.tab === 'mapa' ? 'full' : ''}${S.tab === 'chat' ? ' chatmain' : ''}"></main>
    <nav class="tabs">${TABS.map(([id, label]) =>
      `<button data-tab="${id}" class="${id === S.tab ? 'on' : ''}"><svg viewBox="0 0 24 24">${ICONS[id]}</svg>${label}</button>`).join('')}</nav>`;
  $app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; renderShell(); });
  document.getElementById('chatbtn').onclick = () => { S.tab = S.tab === 'chat' ? 'inicio' : 'chat'; renderShell(); };
  updateChatBadge();
  if (S.map) { S.map.remove(); S.map = null; }
  ({ tasqueiros: viewTasqueiros, agenda: viewAgenda, inicio: viewHome, jantares: viewDinners, votacoes: viewPolls, mapa: viewMap, grupo: viewGroup, chat: viewChat })[S.tab]();
}
const $main = () => document.getElementById('main');

function openModal(html, bind) {
  $modal.innerHTML = `<form method="dialog">${html}</form>`;
  bind($modal.querySelector('form'));
  $modal.showModal();
}
const closeModal = () => $modal.close();
$modal.addEventListener('click', e => { if (e.target === $modal) closeModal(); });

// ---------- início ----------
function viewHome() {
  $main().innerHTML = `
  <section class="home">
    <div class="clip">
      <video src="home.mp4?v=26" poster="poster.jpg?v=26" autoplay muted loop playsinline preload="auto" aria-label="Vinho tinto a ser servido num copo"></video>
    </div>
    <h1 class="home-title">Bem-vindo ao melhor grupo das tascas</h1>
    <p class="home-sub home-hello">${avatar(S.profile.avatar_url, S.profile.username, 30)} Olá, ${esc(S.profile.username)}. A mesa está posta.</p>
  </section>`;
  // Alguns telemóveis só arrancam o vídeo depois de o chamar explicitamente
  const v = $main().querySelector('video');
  v.muted = true;
  v.play?.().catch(() => {});
}

// ---------- jantares e presenças ----------
async function viewDinners() {
  const main = $main();
  main.innerHTML = '<p class="empty">A carregar…</p>';
  const [d, a, ph] = await Promise.all([
    sb.from('dinners').select('*').order('dinner_date', { ascending: false }),
    sb.from('attendance').select('dinner_id, member_id'),
    sb.from('dinner_photos').select('id, dinner_id, path, url').order('created_at'),
    loadRoster(), loadMembers(),
  ]);
  const dinners = d.data ?? [];
  const photos = ph.data ?? [];
  let att = a.data ?? [];
  const trophies = await loadTrophies(dinners, att);
  const here = (did, mid) => att.some(x => x.dinner_id === did && x.member_id === mid);

  const draw = () => {
    const years = [...new Set(dinners.map(x => x.dinner_date.slice(0, 4)))].sort().reverse();
    if (!years.includes(S.year)) S.year = years.includes(String(new Date().getFullYear())) ? String(new Date().getFullYear()) : years[0];
    const ofYear = dinners.filter(x => x.dinner_date.startsWith(S.year ?? ''));
    const ids = new Set(ofYear.map(x => x.id));
    const past = ofYear.filter(x => x.dinner_date <= todayIso()).length;
    const rank = S.roster.map(m => ({ m, n: att.filter(x => x.member_id === m.id && ids.has(x.dinner_id)).length }))
      .filter(r => r.n > 0 || trophies[S.year]?.[r.m.id]).sort((x, y) => y.n - x.n || x.m.name.localeCompare(y.m.name));
    let html = '';
    if (years.length) html += `<div class="years" role="tablist">${years.map(y =>
      `<button role="tab" aria-selected="${y === S.year}" class="yr ${y === S.year ? 'on' : ''}" data-year="${y}">${y}</button>`).join('')}</div>`;
    if (years.length) html += `<div class="card rank"><h2 style="margin-bottom:8px">Presenças em ${S.year} (${past} ${past === 1 ? 'jantar' : 'jantares'})</h2>${
      rank.length ? rank.map(({ m, n }) =>
      `<div class="rank-row"><span class="rk-name">${memberAvatar(m, 24)}${founderTag(m)}${trophyTag(trophies[S.year]?.[m.id]) || (m.founder ? ' ' : '')}${esc(m.name)}</span><div class="bar"><i style="width:${past ? Math.min(100, n / past * 100) : 0}%"></i></div><b>${n}</b></div>`).join('')
      : '<p style="margin:0;color:var(--rose)">Ainda sem presenças marcadas neste ano.</p>'}</div>`;
    if (!dinners.length) html += '<p class="empty">Ainda não há jantares registados.</p>';
    if (ofYear.length) html += `<div class="year">Jantares de ${S.year}</div>`;
    for (const x of ofYear) {
      const canEdit = canEditDinner(x);
      const pics = photos.filter(p => p.dinner_id === x.id);
      const canPhoto = S.profile.is_admin && x.dinner_date <= todayIso() && pics.length < 2;
      html += `<div class="card">
        ${pics.length ? `<div class="dphotos n${pics.length}">${pics.map(p => safeImg(p.url) ? `<button class="dphoto" data-ph="${p.id}" aria-label="Ver foto"><img src="${esc(p.url)}" alt="" loading="lazy"></button>` : '').join('')}</div>` : ''}
        <div class="small">${esc(fmtDate(x.dinner_date))}</div>
        <h2>${esc(x.restaurant)}</h2>
        ${x.city ? `<div class="small">${esc(x.city)}${x.lat == null ? ' · sem localização no mapa' : ''}</div>` : ''}
        ${x.organizer_id ? `<div class="small">Combinado por ${esc(S.roster.find(m => m.id === x.organizer_id)?.name ?? '?')}</div>` : ''}
        ${x.notes ? `<p style="margin:6px 0 0">${esc(x.notes)}</p>` : ''}
        <div class="small" style="margin-top:8px">${att.filter(a => a.dinner_id === x.id).length} presentes</div>
        <div class="chips">${S.roster.map(m => `<button class="chip ${here(x.id, m.id) ? 'on' : ''}" data-d="${x.id}" data-u="${m.id}">${here(x.id, m.id) ? '✓ ' : ''}${m.founder ? '⚜️ ' : ''}${esc(m.name)}</button>`).join('')}</div>
        <div style="display:flex;flex-wrap:wrap;gap:0 14px;margin-top:6px">
          ${canEdit ? `<button class="link" data-edit="${x.id}" style="padding-left:0">Editar</button>` : ''}
          ${pics.length ? `<button class="link vf" data-vf="${x.id}" style="padding-left:0"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/></svg> Ver fotos (${pics.length})</button>` : ''}
          ${canPhoto ? `<label class="link" style="padding-left:0;margin:0;font-size:16px;display:inline-flex;align-items:center;cursor:pointer">+ Foto (${pics.length}/2)<input type="file" accept="image/*" class="hidden" data-addph="${x.id}"></label>` : ''}
        </div>
      </div>`;
    }
    main.innerHTML = html + '<button class="btn fab" id="add">+ Novo jantar</button>';
    main.querySelectorAll('.chip').forEach(b => b.onclick = () => toggle(+b.dataset.d, +b.dataset.u));
    main.querySelectorAll('[data-year]').forEach(b => b.onclick = () => { S.year = b.dataset.year; draw(); window.scrollTo(0, 0); });
    main.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => dinnerForm(dinners.find(x => x.id === +b.dataset.edit)));
    main.querySelectorAll('[data-addph]').forEach(inp => inp.onchange = async () => {
      const f = inp.files?.[0]; inp.value = ''; if (!f) return;
      toast('A enviar a foto…');
      try { await uploadDinnerPhoto(+inp.dataset.addph, f); toast('Foto adicionada'); viewDinners(); }
      catch (e) { toast('Não foi possível enviar: ' + errMsg(e)); }
    });
    const gallery = (dinnerId, firstId) => {
      const dn = dinners.find(x => x.id === dinnerId);
      const list = photos.filter(p => p.dinner_id === dinnerId).sort((a, b) => (b.id === firstId) - (a.id === firstId));
      openModal(`<p style="margin:0 0 12px"><b>${esc(dn.restaurant)}</b><br><span class="small">${esc(fmtDate(dn.dinner_date))}</span></p>
        ${list.map(p => `<div class="viewer">${safeImg(p.url) ? `<img src="${esc(p.url)}" alt="Foto do jantar">` : ''}
          ${S.profile.is_admin ? `<button type="button" class="link red" data-phdel="${p.id}" style="padding:8px 0 0">Apagar esta foto</button>` : ''}</div>`).join('')}
        <button type="button" class="btn ghost" id="phclose" style="margin-top:6px">Fechar</button>`, f => {
        f.querySelector('#phclose').onclick = closeModal;
        f.querySelectorAll('[data-phdel]').forEach(b => b.onclick = async () => {
          const p = list.find(x => x.id === +b.dataset.phdel);
          if (!confirm('Apagar esta foto do jantar?')) return;
          await sb.storage.from('dinner-photos').remove([p.path]);
          const { error } = await sb.from('dinner_photos').delete().eq('id', p.id);
          if (error) return toast(errMsg(error));
          closeModal(); viewDinners();
        });
      });
    };
    main.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => { const p = photos.find(x => x.id === +b.dataset.ph); gallery(p.dinner_id, p.id); });
    main.querySelectorAll('[data-vf]').forEach(b => b.onclick = () => gallery(+b.dataset.vf));
    document.getElementById('add').onclick = () => dinnerForm(null);
  };

  const toggle = async (did, mid) => {
    if (myMember()?.id !== mid && !S.profile.is_admin) {
      return toast(myMember() ? 'Só podes marcar a tua presença. Um admin pode marcar os outros.' : 'A tua conta ainda não está ligada a um membro. Pede a um admin.');
    }
    const on = here(did, mid);
    att = on ? att.filter(x => !(x.dinner_id === did && x.member_id === mid)) : [...att, { dinner_id: did, member_id: mid }];
    draw();
    const { error } = on
      ? await sb.from('attendance').delete().eq('dinner_id', did).eq('member_id', mid)
      : await sb.from('attendance').insert({ dinner_id: did, member_id: mid });
    if (error) { toast(errMsg(error)); viewDinners(); }
  };
  draw();
}

function dinnerForm(d, presetIso = null, after = null) {
  const done = () => { closeModal(); (after ?? viewDinners)(); };
  let coords = d?.lat != null ? { lat: d.lat, lng: d.lng } : null;
  openModal(`
    <h1>${d ? 'Editar jantar' : 'Novo jantar'}</h1>
    <label>Data (DD/MM/AAAA)<input name="date" inputmode="numeric" value="${esc(shortDate(d?.dinner_date ?? presetIso ?? todayIso()))}" required></label>
    <label>Restaurante<input name="restaurant" value="${esc(d?.restaurant?.startsWith('Jantar de ') ? '' : d?.restaurant)}" placeholder="Tasca do Zé" required></label>
    <label>Localidade ou morada<input name="city" value="${esc(d?.city)}" placeholder="Barcelos"></label>
    <button type="button" class="btn ghost" id="search"></button>
    <div class="results" id="results" style="margin:8px 0 14px"></div>
    <label>Quem combinou o jantar<select name="org" style="display:block;width:100%;margin-top:6px;padding:12px;font-size:16px;border:1px solid var(--line);border-radius:12px;background:#fff;color:var(--ink)">
      <option value="">Ninguém / não sei</option>${S.roster.map(m => `<option value="${m.id}" ${m.id === (d ? d.organizer_id : myMember()?.id) ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
    <label>Notas<textarea name="notes" placeholder="O cabrito estava divinal">${esc(d?.notes)}</textarea></label>
    <button class="btn" id="save" value="save">Guardar</button>
    ${d ? '<button type="button" class="btn danger" id="del">Apagar jantar</button>' : ''}
    <button type="button" class="btn ghost" id="cancel">Cancelar</button>
    <p class="small">Pesquisa de localização: © contribuidores OpenStreetMap.</p>`, f => {
    const sBtn = f.querySelector('#search');
    const label = () => sBtn.textContent = coords ? 'Localização definida (procurar de novo)' : 'Procurar localização no mapa';
    label();
    f.querySelector('#cancel').onclick = closeModal;
    sBtn.onclick = async () => {
      const q = [f.restaurant.value, f.city.value].filter(Boolean).join(', ');
      if (!q) return;
      const box = f.querySelector('#results');
      box.innerHTML = '<p class="small">A procurar…</p>';
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=pt&limit=5&q=${encodeURIComponent(q)}`);
        const list = await r.json();
        if (!list.length) { box.innerHTML = '<p class="small">Nada encontrado. Experimenta só a localidade (ex: Barcelos).</p>'; return; }
        box.innerHTML = list.map((p, i) => `<button type="button" data-i="${i}">${esc(p.display_name)}</button>`).join('');
        box.querySelectorAll('button').forEach(b => b.onclick = () => {
          const p = list[+b.dataset.i]; coords = { lat: +p.lat, lng: +p.lon }; box.innerHTML = ''; label(); toast('Localização definida');
        });
      } catch { box.innerHTML = '<p class="small">Sem ligação para procurar a localização.</p>'; }
    };
    if (d) f.querySelector('#del').onclick = async () => {
      if (!confirm('Apagar este jantar? As presenças também são apagadas.')) return;
      await sb.from('dinners').delete().eq('id', d.id); done();
    };
    f.onsubmit = async e => {
      e.preventDefault();
      const iso = toIso(f.date.value);
      if (!iso) return toast('Data inválida. Usa DD/MM/AAAA.');
      const row = { dinner_date: iso, restaurant: f.restaurant.value.trim(), city: f.city.value.trim() || null,
        notes: f.notes.value.trim() || null, lat: coords?.lat ?? null, lng: coords?.lng ?? null,
        organizer_id: f.org.value ? +f.org.value : null };
      if (!row.restaurant) return toast('Falta o restaurante.');
      f.querySelector('#save').disabled = true;
      const { error } = d ? await sb.from('dinners').update(row).eq('id', d.id)
                          : await sb.from('dinners').insert({ ...row, created_by: S.profile.id });
      f.querySelector('#save').disabled = false;
      if (error) return toast(errMsg(error));
      // Se o jantar tem um só local no mapa, a posição corrigida aqui passa também para esse local
      if (d && coords && (coords.lat !== d.lat || coords.lng !== d.lng)) {
        const { data: pl } = await sb.from('places').select('id').eq('dinner_id', d.id);
        if (pl?.length === 1) await sb.from('places').update({ lat: coords.lat, lng: coords.lng, name: row.restaurant }).eq('id', pl[0].id);
      }
      done();
    };
  });
}

// ---------- votações ----------
async function viewPolls() {
  const main = $main();
  main.innerHTML = '<p class="empty">A carregar…</p>';
  const { error: te } = await sb.rpc('ensure_tasco_poll'); // em dezembro cria/atualiza o Tasco do ano
  const [{ data, error: pe }, { data: dn }] = await Promise.all([
    sb.from('polls').select('id, question, closes_at, created_by, kind, year, winner_option_id, poll_options!poll_id(id, label, dinner_id), votes(option_id, user_id)').order('created_at', { ascending: false }),
    sb.from('dinners').select('id, dinner_date, organizer_id'),
    loadMembers(), loadRoster(),
  ]);
  if (pe) {
    main.innerHTML = `<div class="card"><h2>Não foi possível carregar as votações</h2><p class="err" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(errMsg(pe))}${pe.details ? '\n' + esc(pe.details) : ''}${pe.hint ? '\n' + esc(pe.hint) : ''}</p>${te ? `<p class="small">Tasco do ano: ${esc(errMsg(te))}</p>` : ''}<button class="btn" id="retry">Tentar de novo</button></div>`;
    document.getElementById('retry').onclick = viewPolls;
    return;
  }
  const polls = (data ?? []).sort((a, b) => (b.kind === 'tasco_do_ano' && !(b.closes_at && new Date(b.closes_at) < new Date())) - (a.kind === 'tasco_do_ano' && !(a.closes_at && new Date(a.closes_at) < new Date())));
  const dinnerOf = id => (dn ?? []).find(x => x.id === id);
  const monthName = iso => new Date(iso + 'T12:00').toLocaleDateString('pt-PT', { month: 'long' });
  let html = polls.length ? '' : '<p class="empty">Ainda não há votações. Cria a primeira!</p>';
  for (const p of polls) {
    const closed = p.closes_at && new Date(p.closes_at) < new Date();
    const total = p.votes.length;
    const mine = p.votes.find(v => v.user_id === S.profile.id)?.option_id;
    const canDel = p.created_by === S.profile.id || S.profile.is_admin;
    const when = p.closes_at ? (closed ? ' · fechada' : ` · fecha a ${new Date(p.closes_at).toLocaleDateString('pt-PT')}`) : '';
    const tasco = p.kind === 'tasco_do_ano';
    const win = p.poll_options.find(o => o.id === p.winner_option_id);
    const winOrg = win && S.roster.find(m => m.id === dinnerOf(win.dinner_id)?.organizer_id);
    html += `<div class="card ${tasco ? 'tasco' : ''}">${tasco ? '<div class="badge">🏆 Tasco do ano</div>' : ''}<h2>${esc(p.question)}</h2>
      <p class="small" style="margin:2px 0 12px">${tasco ? 'Escolham o melhor tasco do ano' : esc(nameOf(p.created_by))} · ${total} ${total === 1 ? 'voto' : 'votos'}${when}</p>
      ${win ? `<div class="winner">🏆 <b>${esc(win.label)}</b> é o Tasco do ano ${p.year}${winOrg ? `<br><span class="small">Combinado por ${esc(winOrg.name)}, que ganha o troféu</span>` : '<br><span class="small">Este jantar não tem ninguém indicado em "Quem combinou".</span>'}</div>` : ''}
      ${tasco && !p.poll_options.length ? '<p class="small">Ainda não há restaurantes deste ano registados. Preenche os jantares deste ano e volta aqui.</p>' : ''}
      ${p.poll_options.sort((a, b) => a.id - b.id).map(o => {
        const voters = p.votes.filter(v => v.option_id === o.id);
        const pct = total ? Math.round(voters.length / total * 100) : 0;
        return `<button class="opt ${mine === o.id ? 'on' : ''}" data-p="${p.id}" data-o="${o.id}" ${closed ? 'disabled' : ''}>
          <span class="fill" style="width:${pct}%"></span>
          <span class="row"><span>${mine === o.id ? '✓ ' : ''}${esc(o.label)}${tasco && dinnerOf(o.dinner_id) ? `<span class="small" style="font-weight:400"> · ${esc(monthName(dinnerOf(o.dinner_id).dinner_date))}</span>` : ''}</span><span class="small">${pct}%</span></span>
          ${voters.length ? `<span class="who small" style="display:block">${voters.map(v => esc(nameOf(v.user_id))).join(', ')}</span>` : ''}
        </button>`;
      }).join('')}
      <div style="display:flex;flex-wrap:wrap;gap:4px 12px">
      ${S.profile.is_admin && !closed ? `<button class="link" data-close="${p.id}" style="padding-left:0">Fechar votação</button>` : ''}
      ${S.profile.is_admin && closed ? `<button class="link" data-reopen="${p.id}" style="padding-left:0">Reabrir</button>` : ''}
      ${canDel && !tasco ? `<button class="link red" data-del="${p.id}" style="padding-left:0">Apagar votação</button>` : ''}</div></div>`;
  }
  main.innerHTML = html + '<button class="btn fab" id="add">+ Nova votação</button>';
  main.querySelectorAll('.opt').forEach(b => b.onclick = async () => {
    const pid = +b.dataset.p, oid = +b.dataset.o;
    const mine = polls.find(p => p.id === pid).votes.find(v => v.user_id === S.profile.id);
    b.disabled = true;
    if (mine) await sb.from('votes').delete().eq('poll_id', pid).eq('user_id', S.profile.id);
    if (mine?.option_id !== oid) {
      const { error } = await sb.from('votes').insert({ poll_id: pid, option_id: oid, user_id: S.profile.id });
      if (error) toast(errMsg(error));
    }
    viewPolls();
  });
  main.querySelectorAll('[data-close]').forEach(b => b.onclick = async () => {
    const p = polls.find(x => x.id === +b.dataset.close);
    if (!confirm(p.kind === 'tasco_do_ano' ? 'Fechar a votação do Tasco do ano? O restaurante com mais votos ganha e quem o combinou recebe o troféu.' : 'Fechar esta votação?')) return;
    const { error } = await sb.rpc('close_poll', { p_poll: p.id });
    if (error) return toast(error.message);
    toast('Votação fechada'); viewPolls();
  });
  main.querySelectorAll('[data-reopen]').forEach(b => b.onclick = async () => {
    if (!confirm('Reabrir esta votação? Se for o Tasco do ano, o troféu de quem combinou é retirado até fechar outra vez.')) return;
    const { error } = await sb.rpc('reopen_poll', { p_poll: +b.dataset.reopen });
    if (error) toast(error.message); viewPolls();
  });
  main.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Apagar esta votação?')) return;
    await sb.from('polls').delete().eq('id', +b.dataset.del); viewPolls();
  });
  document.getElementById('add').onclick = pollForm;
}

function pollForm() {
  openModal(`
    <h1>Nova votação</h1>
    <div class="ptype" role="radiogroup" aria-label="Tipo de votação">
      <label><input type="radio" name="kind" value="normal" checked><span>Votação normal</span></label>
      <label><input type="radio" name="kind" value="tasco"><span>🏆 Tasco do ano ${new Date().getFullYear()}</span></label>
    </div>
    <div id="normal">
      <label>Pergunta<input name="q" placeholder="Onde vamos em janeiro?"></label>
      <div id="opts"></div>
      <button type="button" class="btn ghost" id="more" style="margin-bottom:14px">+ Adicionar opção</button>
      <label>Fecha daqui a quantos dias? (vazio = sem prazo)<input name="days" inputmode="numeric"></label>
    </div>
    <div id="tasco" class="hidden">
      <p style="margin:0 0 8px">A votação é criada com todos os tascos de janeiro a dezembro de ${new Date().getFullYear()}. Os que forem registados depois entram sozinhos enquanto estiver aberta. Só um admin a pode fechar.</p>
      <div id="tlist" class="small" style="margin-bottom:14px">A carregar os tascos…</div>
    </div>
    <button class="btn" id="save">Criar votação</button>
    <button type="button" class="btn ghost" id="cancel">Cancelar</button>`, f => {
    const year = new Date().getFullYear();
    let tascoLoaded = false;
    f.querySelectorAll('[name=kind]').forEach(r => r.onchange = async () => {
      const tasco = f.kind.value === 'tasco';
      f.querySelector('#normal').classList.toggle('hidden', tasco);
      f.querySelector('#tasco').classList.toggle('hidden', !tasco);
      if (tasco && !tascoLoaded) {
        tascoLoaded = true;
        const { data } = await sb.from('dinners').select('dinner_date, restaurant')
          .gte('dinner_date', `${year}-01-01`).lt('dinner_date', `${year + 1}-01-01`).order('dinner_date');
        const list = (data ?? []).filter(d => !d.restaurant.startsWith('Jantar de '));
        f.querySelector('#tlist').innerHTML = list.length
          ? `<b>${list.length} ${list.length === 1 ? 'tasco' : 'tascos'}:</b><ul style="margin:6px 0 0;padding-left:18px">${list.map(d => `<li>${esc(d.restaurant)} <span style="opacity:.7">· ${esc(MONTHS[+d.dinner_date.slice(5, 7) - 1])}</span></li>`).join('')}</ul>`
          : 'Ainda não há tascos deste ano registados nos Jantares. A votação é criada na mesma e as opções aparecem à medida que os jantares forem registados.';
      }
    });
    const opts = f.querySelector('#opts');
    const add = () => { const n = opts.children.length + 1; opts.insertAdjacentHTML('beforeend', `<label>Opção ${n}<input name="o"></label>`); };
    add(); add();
    f.querySelector('#more').onclick = add;
    f.querySelector('#cancel').onclick = closeModal;
    f.onsubmit = async e => {
      e.preventDefault();
      if (f.kind.value === 'tasco') {
        f.querySelector('#save').disabled = true;
        const { data, error } = await sb.rpc('create_tasco_poll');
        if (error) { f.querySelector('#save').disabled = false; return toast(errMsg(error)); }
        const r = Array.isArray(data) ? data[0] : data;
        closeModal(); toast(r?.created ? 'Votação do Tasco do ano criada' : 'A votação do Tasco do ano já existia: está no topo da lista'); viewPolls();
        return;
      }
      const q = f.q.value.trim();
      const options = [...f.querySelectorAll('[name=o]')].map(i => i.value.trim()).filter(Boolean);
      if (!q || options.length < 2) return toast('Escreve a pergunta e pelo menos 2 opções.');
      const days = parseInt(f.days.value, 10);
      f.querySelector('#save').disabled = true;
      try {
        const { data, error } = await sb.from('polls').insert({ question: q, created_by: S.profile.id,
          closes_at: days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null }).select('id').single();
        if (error) throw new Error('criar a votação: ' + errMsg(error));
        const { error: oe } = await sb.from('poll_options').insert(options.map(label => ({ poll_id: data.id, label })));
        if (oe) {
          await sb.from('polls').delete().eq('id', data.id); // não deixa votações sem opções
          throw new Error('guardar as opções: ' + errMsg(oe));
        }
      } catch (err) {
        f.querySelector('#save').disabled = false;
        return alert('Não foi possível criar a votação.\n\n' + (err.message || err));
      }
      closeModal(); viewPolls();
    };
  });
}

// ---------- mapa ----------
async function viewMap() {
  const main = $main();
  main.innerHTML = '<div id="map"></div><div id="mappanel" class="mappanel hidden"></div>';
  S.map = L.map('map').setView([39.6, -8.1], 6);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap' }).addTo(S.map);
  const [{ data: dn }, { data: pl }] = await Promise.all([
    sb.from('dinners').select('id, restaurant, city, lat, lng, dinner_date, organizer_id').order('dinner_date'),
    sb.from('places').select('id, dinner_id, position, name, city, lat, lng, notes').order('position'),
    loadRoster(),
  ]);
  if (!S.map) return;
  const dinners = dn ?? [], places = pl ?? [];
  const dById = new Map(dinners.map(d => [d.id, d]));
  // Um ponto por local; jantares sem locais registados usam a posição do próprio jantar
  const spots = [
    ...places.map(p => ({ ...p, dinner: dById.get(p.dinner_id) })),
    ...dinners.filter(d => !places.some(p => p.dinner_id === d.id)).map(d => ({ name: d.restaurant, city: d.city, lat: d.lat, lng: d.lng, dinner: d })),
  ].filter(x => x.dinner);
  const by = new Map();
  for (const x of spots.filter(x => x.lat != null && x.lng != null)) {
    const k = `${x.name.toLowerCase()}|${x.lat.toFixed(3)}|${x.lng.toFixed(3)}`;
    const g = by.get(k) ?? { ...x, visits: [], ids: [] };
    if (x.id) g.ids.push(x.id);
    const org = S.roster.find(m => m.id === x.dinner.organizer_id);
    g.visits.push(`${monthYear(x.dinner.dinner_date)}${org ? ' · ' + org.name : ''}`); by.set(k, g);
  }
  const pts = [...by.values()];
  const missing = spots.filter(x => x.id && (x.lat == null || x.lng == null));
  document.getElementById('sub').textContent = `${pts.length} ${pts.length === 1 ? 'tasca no mapa' : 'tascas no mapa'} · pontos maiores, mais visitas`;
  const bounds = [];
  for (const g of pts) {
    L.circleMarker([g.lat, g.lng], { radius: 9 + Math.min(g.visits.length, 5) * 2, color: '#fff', weight: 2, fillColor: '#7A1F1F', fillOpacity: .9 })
      .addTo(S.map).bindPopup(`<b>${esc(g.name)}</b>${g.city ? '<br>' + esc(g.city) : ''}${g.notes ? '<br><i>' + esc(g.notes) + '</i>' : ''}<br>${g.visits.map(esc).join('<br>')}${
        S.profile.is_admin && g.ids.length ? `<br><button class="link" data-fix="${g.ids.join(',')}" style="padding:6px 0 0">Corrigir posição</button>` : ''}`);
    bounds.push([g.lat, g.lng]);
  }
  if (bounds.length > 1) S.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
  else if (bounds.length === 1) S.map.setView(bounds[0], 12);
  setTimeout(() => S.map?.invalidateSize(), 100);
  if (S.profile.is_admin) mapPanel(missing, spots.filter(x => x.id));
}

const monthYear = iso => { const [y, m] = iso.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

async function geocode(q) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=pt,es&viewbox=-9.3,42.6,-7.6,40.8&q=${encodeURIComponent(q)}`;
  const r = await fetch(url);
  const j = await r.json();
  return j[0] ? { lat: +j[0].lat, lng: +j[0].lon, label: j[0].display_name } : null;
}
const pause = ms => new Promise(r => setTimeout(r, ms));

// Lê coordenadas coladas: "41.53, -8.61" ou um link longo do Google Maps
function parseCoords(txt) {
  const m = txt.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ?? txt.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/) ?? txt.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

function mapPanel(missing, all) {
  const el = document.getElementById('mappanel');
  el.classList.remove('hidden');
  let fixing = null, pin = null;
  const sorted = [...all].sort((a, b) => b.dinner.dinner_date.localeCompare(a.dinner.dinner_date));

  const idle = () => {
    fixing = null; if (pin) { pin.remove(); pin = null; }
    S.map.getContainer().style.cursor = '';
    el.innerHTML = `<details ${missing.length ? 'open' : ''}><summary><b>Ferramentas de admin</b>${missing.length ? ` · ${missing.length} sem posição` : ''}</summary>
      <label style="margin:10px 0">Corrigir a posição de um local
        <select id="pick" style="display:block;width:100%;margin-top:6px;padding:10px;font-size:16px;border:1px solid var(--line);border-radius:12px;background:#fff">
          <option value="">Escolhe o local…</option>${sorted.map(x => `<option value="${x.id}">${x.lat == null ? '⚠ ' : ''}${esc(x.name)} · ${esc(monthYear(x.dinner.dinner_date))}</option>`).join('')}
        </select></label>
      ${missing.length ? '<button class="btn ghost" id="geo">Procurar automaticamente os que faltam</button>' : ''}
      <p class="small" style="margin:8px 0 0">⚠ = ainda sem posição. Também podes tocar num ponto do mapa e escolher "Corrigir posição".</p></details>`;
    el.querySelector('#pick').onchange = e => e.target.value && fix([+e.target.value]);
    const geo = el.querySelector('#geo');
    if (geo) geo.onclick = () => autoLocate(geo);
  };

  const fix = ids => {
    const x = all.find(a => a.id === ids[0]);
    fixing = ids; S.map.closePopup();
    S.map.getContainer().style.cursor = 'crosshair';
    if (x.lat != null) { S.map.setView([x.lat, x.lng], 15); S.map.panBy([0, 130]); }
    el.innerHTML = `<b>Onde fica "${esc(x.name)}"?</b>
      <p class="small" style="margin:4px 0 6px">Toca no mapa no sítio certo, <b>ou</b> cola as coordenadas do Google Maps.</p>
      <details class="small" style="margin-bottom:8px"><summary style="cursor:pointer">Como copio as coordenadas?</summary>
        No PC: botão direito em cima do restaurante no Google Maps e clica nos números que aparecem no topo do menu.
        No telemóvel: carrega uns segundos em cima do sítio e copia os números que aparecem na barra de pesquisa.</details>
      <label style="margin-bottom:10px">Coordenadas<input id="coords" placeholder="41.5317, -8.6189" inputmode="decimal"></label>
      <button class="btn" id="savefix" disabled>Guardar posição</button>
      <button class="btn ghost" id="cancelfix">Cancelar</button>`;
    const inp = el.querySelector('#coords'), save = el.querySelector('#savefix');
    const setPin = c => {
      if (pin) pin.setLatLng([c.lat, c.lng]);
      else pin = L.circleMarker([c.lat, c.lng], { radius: 12, color: '#fff', weight: 3, fillColor: '#C9A227', fillOpacity: 1 }).addTo(S.map);
      inp.value = `${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}`; save.disabled = false;
    };
    inp.oninput = () => { const c = parseCoords(inp.value); save.disabled = !c; if (c) { setPin(c); S.map.setView([c.lat, c.lng], 16); S.map.panBy([0, 130]); } };
    const onMap = ev => fixing && setPin({ lat: ev.latlng.lat, lng: ev.latlng.lng });
    S.map.on('click', onMap);
    el.querySelector('#cancelfix').onclick = () => { S.map.off('click', onMap); idle(); };
    save.onclick = async () => {
      const c = parseCoords(inp.value); if (!c) return;
      save.disabled = true;
      const { error } = await sb.from('places').update({ lat: c.lat, lng: c.lng }).in('id', fixing);
      if (error) { save.disabled = false; return toast(errMsg(error)); }
      toast('Posição guardada'); renderShell();
    };
  };

  S.map.on('popupopen', ev => {
    ev.popup.getElement()?.querySelector('[data-fix]')?.addEventListener('click', b => fix(b.currentTarget.dataset.fix.split(',').map(Number)));
  });

  const autoLocate = async btn => {
    btn.disabled = true;
    let ok = 0;
    for (const [i, x] of missing.entries()) {
      btn.textContent = `A procurar ${i + 1} de ${missing.length}…`;
      const tries = [x.city ? `${x.name}, ${x.city}` : null, `${x.name}, Portugal`].filter(Boolean);
      let hit = null;
      for (const q of tries) { try { hit = await geocode(q); } catch {} await pause(1100); if (hit) break; }
      if (hit) { await sb.from('places').update({ lat: hit.lat, lng: hit.lng }).eq('id', x.id); ok++; }
    }
    toast(`${ok} de ${missing.length} encontrados. Confirma-os no mapa.`);
    renderShell();
  };

  idle();
}

// ---------- agenda: todos os meses com organizador ----------
async function viewAgenda() {
  const main = $main();
  main.innerHTML = '<p class="empty">A carregar…</p>';
  const [{ data }] = await Promise.all([
    sb.from('dinners').select('id, dinner_date, restaurant, city, organizer_id, created_by, lat, lng, notes').order('dinner_date'),
    loadRoster(),
  ]);
  const dinners = data ?? [];
  const now = new Date(), thisYear = now.getFullYear();
  const years = [...new Set([...dinners.map(d => +d.dinner_date.slice(0, 4)), thisYear, thisYear + 1])].sort((a, b) => b - a);
  if (!years.includes(S.agendaYear)) S.agendaYear = now.getMonth() === 11 ? thisYear + 1 : thisYear;
  const y = S.agendaYear;
  const today = todayIso();
  const rows = MONTHS.map((name, i) => {
    const ym = `${y}-${String(i + 1).padStart(2, '0')}`;
    const list = dinners.filter(d => d.dinner_date.startsWith(ym));
    const monthPast = ym < today.slice(0, 7);
    return { name, ym, list, monthPast };
  });
  const planned = rows.filter(r => r.list.length).length;
  const pill = (cls, txt) => `<span class="pill ${cls}">${txt}</span>`;
  main.innerHTML = `
    <div class="years">${years.map(v => `<button class="yr ${v === y ? 'on' : ''}" data-ay="${v}">${v}</button>`).join('')}</div>
    <div class="card rank" style="margin-bottom:14px"><h2>${y}</h2>
      <p style="margin:4px 0 0;color:var(--rose)">${planned} de 12 meses com jantar${y < thisYear ? '' : planned < 12 ? ` · faltam marcar ${12 - planned}` : ' · ano completo'}</p></div>
    <div class="agenda">${rows.map(r => {
      if (!r.list.length) return `<div class="ag-row ${r.monthPast ? 'muted' : ''}">
        <div class="ag-m">${r.name}</div>
        <div class="ag-b">${r.monthPast ? '<span class="small">Sem jantar registado</span>' : `<button class="link" data-new="${r.ym}" style="padding-left:0">+ Marcar jantar</button>`}</div>
        ${pill(r.monthPast ? 'none' : 'open', r.monthPast ? 'Sem registo' : 'Por marcar')}</div>`;
      return r.list.map(d => {
        const org = S.roster.find(m => m.id === d.organizer_id);
        const done = d.dinner_date <= today;
        const placeholder = d.restaurant.startsWith('Jantar de ');
        return `<div class="ag-row">
          <div class="ag-m">${r.name}<div class="small">${done || placeholder ? '' : esc(fmtDate(d.dinner_date).replace(/ de \d{4}$/, ''))}</div></div>
          <div class="ag-b"><b>${placeholder ? '<span class="small">Restaurante por indicar</span>' : esc(d.restaurant)}</b>
            <div class="small">${org ? `Organizado por ${founderTag(org)}${founderTag(org) ? ' ' : ''}${esc(org.name)}` : 'Organizador por indicar'}</div>
            ${!done && canEditDinner(d) ? `<button class="link" data-complete="${d.id}" style="padding-left:0">${placeholder ? 'Completar' : 'Editar'}</button>` : ''}</div>
          ${pill(done ? 'done' : 'plan', done ? 'Realizado' : 'Programado')}</div>`;
      }).join('');
    }).join('')}</div>
    <p class="small" style="text-align:center;margin-top:14px">Para marcar um mês basta escolher quem organiza; o restaurante e o dia podem ser indicados depois em "Completar". A agenda atualiza-se sozinha.</p>`;
  main.querySelectorAll('[data-ay]').forEach(b => b.onclick = () => { S.agendaYear = +b.dataset.ay; viewAgenda(); });
  main.querySelectorAll('[data-new]').forEach(b => b.onclick = () => quickPlan(b.dataset.new));
  main.querySelectorAll('[data-complete]').forEach(b => b.onclick = () => dinnerForm(dinners.find(d => d.id === +b.dataset.complete), null, viewAgenda));
}

const canEditDinner = d => d.created_by === S.profile.id || S.profile.is_admin || myMember()?.id === d.organizer_id;

// Marcar um mês só com quem organiza; o resto completa-se depois
function quickPlan(ym) {
  const [y, m] = ym.split('-');
  const month = MONTHS[+m - 1];
  openModal(`
    <h1>Marcar ${month} ${y}</h1>
    <p class="small" style="margin:-8px 0 16px">Escolhe só quem organiza. O restaurante, o dia e o local podem ser indicados depois, em "Completar".</p>
    <label>Quem organiza<select name="org" required style="display:block;width:100%;margin-top:6px;padding:12px;font-size:16px;border:1px solid var(--line);border-radius:12px;background:#fff;color:var(--ink)">
      <option value="">Escolhe…</option>${S.roster.map(r => `<option value="${r.id}" ${r.id === myMember()?.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>
    <button class="btn" id="save">Marcar</button>
    <button type="button" class="btn ghost" id="full">Preencher já tudo</button>
    <button type="button" class="btn ghost" id="cancel">Cancelar</button>`, f => {
    f.querySelector('#cancel').onclick = closeModal;
    f.querySelector('#full').onclick = () => { closeModal(); dinnerForm(null, `${ym}-01`, viewAgenda); };
    f.onsubmit = async e => {
      e.preventDefault();
      if (!f.org.value) return toast('Escolhe quem organiza.');
      f.querySelector('#save').disabled = true;
      const { error } = await sb.from('dinners').insert({ dinner_date: `${ym}-01`, restaurant: `Jantar de ${month}`,
        organizer_id: +f.org.value, created_by: S.profile.id });
      if (error) { f.querySelector('#save').disabled = false; return toast(errMsg(error)); }
      closeModal(); toast(`${month[0].toUpperCase() + month.slice(1)} marcado`); viewAgenda();
    };
  });
}

// ---------- tasqueiros: gostos de cada um ----------
const FAVS = [
  ['fav_starter', 'Entrada', 'Pataniscas de bacalhau'],
  ['fav_soup', 'Sopa', 'Caldo verde'],
  ['fav_main', 'Prato principal', 'Rojões à minhota'],
  ['fav_dessert', 'Sobremesa', 'Leite creme queimado'],
  ['fav_drink', 'Bebida', 'Vinho verde tinto'],
];
const favCount = m => FAVS.filter(([k]) => m[k]).length;

async function viewTasqueiros() {
  const main = $main();
  main.innerHTML = '<p class="empty">A carregar…</p>';
  await Promise.all([loadRoster(), loadMembers()]);
  const me = myMember();
  const admin = S.profile.is_admin;
  const others = S.roster.filter(m => m.id !== me?.id).sort((a, b) => (favCount(b) > 0) - (favCount(a) > 0) || a.name.localeCompare(b.name));
  const filled = S.roster.filter(m => favCount(m) > 0).length;
  const card = (m, mine) => `<div class="card tq ${mine ? 'mine' : ''}">
    <div class="tq-head">${memberAvatar(m, 48)}<div><h2>${founderTag(m)}${founderTag(m) ? ' ' : ''}${esc(m.name)}</h2>
      <div class="small">${mine ? 'Os teus gostos' : favCount(m) ? `${favCount(m)} de 5 preenchidos` : 'Ainda não preencheu'}</div></div></div>
    ${favCount(m) || mine ? `<dl class="favs">${FAVS.map(([k, label]) => `<div><dt>${label}</dt><dd>${m[k] ? esc(m[k]) : '<span class="small">Por preencher</span>'}</dd></div>`).join('')}</dl>` : ''}
    ${mine || admin ? `<button class="${mine ? 'btn' : 'link'}" data-fav="${m.id}" ${mine ? 'style="margin-top:12px"' : 'style="padding-left:0"'}>${mine ? (favCount(m) ? 'Editar os meus gostos' : 'Preencher os meus gostos') : 'Editar gostos'}</button>` : ''}
  </div>`;
  main.innerHTML = `
    <p class="small" style="margin:0 0 12px">${filled} de ${S.roster.length} tasqueiros já escolheram os seus pratos de eleição.</p>
    ${me ? card(me, true) : '<div class="card install"><h2>A tua conta não está ligada a um membro</h2><p class="small" style="margin:6px 0 0">Pede a um admin para a ligar no separador Grupo, para poderes escolher os teus gostos.</p></div>'}
    <div class="tq-grid">${others.map(m => card(m, false)).join('')}</div>`;
  main.querySelectorAll('[data-fav]').forEach(b => b.onclick = () => favForm(S.roster.find(m => m.id === +b.dataset.fav)));
}

function favForm(m) {
  const mine = m.id === myMember()?.id;
  openModal(`
    <h1>${mine ? 'Os meus gostos' : 'Gostos de ' + esc(m.name)}</h1>
    <p class="small" style="margin:-8px 0 16px">Um de cada. Podes deixar em branco o que não quiseres escolher.</p>
    ${FAVS.map(([k, label, ex]) => `<label>${label}<input name="${k}" maxlength="60" value="${esc(m[k] ?? '')}" placeholder="Ex.: ${esc(ex)}"></label>`).join('')}
    <button class="btn" id="save">Guardar</button>
    <button type="button" class="btn ghost" id="cancel">Cancelar</button>`, f => {
    f.querySelector('#cancel').onclick = closeModal;
    f.onsubmit = async e => {
      e.preventDefault();
      f.querySelector('#save').disabled = true;
      const v = k => f[k].value;
      const { error } = await sb.rpc('set_favorites', { p_member: m.id, p_starter: v('fav_starter'), p_soup: v('fav_soup'),
        p_main: v('fav_main'), p_dessert: v('fav_dessert'), p_drink: v('fav_drink') });
      if (error) { f.querySelector('#save').disabled = false; return toast(errMsg(error)); }
      closeModal(); toast('Gostos guardados'); viewTasqueiros();
    };
  });
}

// ---------- chat (só texto, 30 dias) ----------
const CHAT_DAYS = 30;
const chatSeenKey = () => 'tq-chat-seen-' + (S.session?.user.id ?? '');
const chatSeen = () => { try { return localStorage.getItem(chatSeenKey()) || '1970-01-01T00:00:00Z'; } catch { return '1970-01-01T00:00:00Z'; } };
const markChatSeen = () => { try { localStorage.setItem(chatSeenKey(), new Date().toISOString()); } catch {} S.chatUnread = 0; updateChatBadge(); };
function updateChatBadge() {
  const b = document.getElementById('chatbadge');
  if (!b) return;
  const n = S.tab === 'chat' ? 0 : (S.chatUnread || 0);
  b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n);
}
const chatName = uid => S.roster.find(m => m.user_id === uid)?.name ?? S.members.find(p => p.id === uid)?.username ?? 'Alguém';
const chatDay = iso => {
  const d = new Date(iso), t = new Date(), y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return 'Hoje';
  if (d.toDateString() === y.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
};
const chatHour = iso => new Date(iso).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });

function chatBubble(m, prev) {
  const mine = m.user_id === S.session.user.id;
  const day = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
  const same = prev && !day && prev.user_id === m.user_id;
  const prof = S.members.find(p => p.id === m.user_id);
  return `${day ? `<div class="cday">${esc(chatDay(m.created_at))}</div>` : ''}
    <div class="cmsg ${mine ? 'mine' : ''} ${same ? 'same' : ''}" data-id="${m.id}">
      ${mine ? '' : (same ? '<span class="av" style="width:30px;height:30px;visibility:hidden"></span>' : avatar(prof?.avatar_url, chatName(m.user_id), 30))}
      <div class="cbub">${!mine && !same ? `<div class="cwho">${esc(chatName(m.user_id))}</div>` : ''}
        <div class="ctext">${esc(m.body)}</div>
        <div class="cmeta">${chatHour(m.created_at)}${mine || S.profile?.is_admin ? ` · <button class="cdel" data-del="${m.id}">apagar</button>` : ''}</div></div>
    </div>`;
}

let chatMsgs = [];
function paintChat(stick = true) {
  const box = document.getElementById('cmsgs');
  if (!box) return;
  const nearEnd = window.innerHeight + window.scrollY >= document.body.scrollHeight - 160;
  box.innerHTML = chatMsgs.length
    ? chatMsgs.map((m, i) => chatBubble(m, chatMsgs[i - 1])).join('')
    : '<p class="empty">Ainda não há mensagens. Escreve a primeira!</p>';
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const { error } = await sb.from('messages').delete().eq('id', +b.dataset.del);
    if (error) return toast(errMsg(error));
    chatMsgs = chatMsgs.filter(m => m.id !== +b.dataset.del); paintChat(false);
  });
  if (stick || nearEnd) window.scrollTo(0, document.body.scrollHeight);
}

async function loadChat() {
  const since = new Date(Date.now() - CHAT_DAYS * 864e5).toISOString();
  const { data, error } = await sb.from('messages').select('id, user_id, body, created_at')
    .gte('created_at', since).order('created_at', { ascending: false }).limit(500);
  if (error) { const box = document.getElementById('cmsgs'); if (box) box.innerHTML = `<p class="err">${esc(errMsg(error))}</p>`; return false; }
  chatMsgs = (data ?? []).reverse();
  return true;
}

async function viewChat() {
  const main = $main();
  main.innerHTML = `
    <p class="small cnote">As mensagens ficam guardadas ${CHAT_DAYS} dias. Só texto.</p>
    <div id="cmsgs"><p class="empty">A carregar…</p></div>
    <form class="composer" id="cform"><textarea id="cin" rows="1" maxlength="1000" placeholder="Escreve uma mensagem…" aria-label="Mensagem"></textarea>
      <button class="send" aria-label="Enviar"><svg viewBox="0 0 24 24"><path d="M3 11.5 21 3l-5.5 18-3.5-7.5z" fill="currentColor"/></svg></button></form>`;
  await Promise.all([loadMembers(), loadRoster()]);
  if (await loadChat()) paintChat(true);
  markChatSeen();
  const cin = document.getElementById('cin');
  const grow = () => { cin.style.height = 'auto'; cin.style.height = Math.min(cin.scrollHeight, 120) + 'px'; };
  cin.oninput = grow; grow();
  cin.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) { e.preventDefault(); document.getElementById('cform').requestSubmit(); } };
  document.getElementById('cform').onsubmit = async e => {
    e.preventDefault();
    const body = cin.value.trim();
    if (!body) return;
    const btn = e.target.querySelector('.send'); btn.disabled = true;
    const { data, error } = await sb.from('messages').insert({ user_id: S.session.user.id, body }).select('id, user_id, body, created_at').single();
    btn.disabled = false;
    if (error) return toast(errMsg(error));
    cin.value = ''; grow(); cin.focus();
    if (!chatMsgs.some(m => m.id === data.id)) chatMsgs.push(data);
    paintChat(true);
  };
}

// Escuta mensagens novas enquanto a app está aberta (tempo real) e conta as não lidas
async function startChatWatch() {
  if (S.chatCh || !S.session) return;
  S.chatUnread = 0;
  S.chatCh = sb.channel('chat-grupo')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async p => {
      const m = p.new;
      if (chatMsgs.some(x => x.id === m.id)) return;
      if (!S.members.some(u => u.id === m.user_id)) await loadMembers();
      chatMsgs.push(m);
      if (S.tab === 'chat') { paintChat(false); markChatSeen(); }
      else if (m.user_id !== S.session?.user.id) { S.chatUnread = (S.chatUnread || 0) + 1; updateChatBadge(); }
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, p => {
      chatMsgs = chatMsgs.filter(x => x.id !== p.old.id);
      if (S.tab === 'chat') paintChat(false);
    })
    .subscribe();
  const { count } = await sb.from('messages').select('id', { count: 'exact', head: true })
    .gt('created_at', chatSeen()).neq('user_id', S.session.user.id);
  S.chatUnread = S.tab === 'chat' ? 0 : (count ?? 0);
  updateChatBadge();
}
function stopChatWatch() { if (S.chatCh) { sb.removeChannel(S.chatCh); S.chatCh = null; } chatMsgs = []; S.chatUnread = 0; }
// ao voltar à app, recarrega o chat se estiver aberto (caso o tempo real tenha falhado em segundo plano)
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && S.tab === 'chat' && S.session && await loadChat()) paintChat(false);
});

// ---------- notificações push ----------
const PUSH_KINDS = [['dinner', 'Novos jantares marcados'], ['poll', 'Novas votações'], ['chat', 'Mensagens do chat']];
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64uToU8 = b => { const p = '='.repeat((4 - b.length % 4) % 4), r = atob((b + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);

async function renderPush() {
  const box = document.getElementById('pushcard');
  if (!box) return;
  const head = '<h2 style="margin-bottom:4px">Notificações</h2>';
  if (!pushSupported()) {
    box.innerHTML = `${head}<p class="small" style="margin:0">${isIOS() && !isStandalone()
      ? 'No iPhone, instala primeiro a app no ecrã principal (ver acima) e abre-a por lá para poderes ativar as notificações.'
      : 'Este navegador não suporta notificações.'}</p>`;
    return;
  }
  let reg, sub = null, prefs = null;
  try { reg = await swReady(); sub = await reg.pushManager.getSubscription(); } catch { box.innerHTML = `${head}<p class="small" style="margin:0">A app ainda não está pronta. Recarrega e tenta de novo.</p>`; return; }
  if (sub) {
    const { data } = await sb.from('push_subscriptions').select('prefs').eq('endpoint', sub.endpoint).maybeSingle();
    prefs = data?.prefs ?? null;
  }
  if (Notification.permission === 'denied') {
    box.innerHTML = `${head}<p class="small" style="margin:0">As notificações estão bloqueadas para esta app. Ativa-as nas definições do telemóvel ou do navegador e volta aqui.</p>`;
    return;
  }
  if (!prefs) {
    box.innerHTML = `${head}<p class="small" style="margin:0 0 10px">Recebe um aviso quando houver um jantar marcado, uma votação nova ou mensagens no chat. Ativa-se em cada aparelho.</p>
      <button class="btn" id="pushOn">Ativar notificações</button>`;
    box.insertAdjacentHTML('beforeend', '<p class="err" id="pusherr" style="margin:10px 0 0" hidden></p>');
    const showErr = msg => { const p = document.getElementById('pusherr'); if (p) { p.textContent = msg; p.hidden = false; } };
    // cada passo tem limite de tempo e diz qual falhou
    const step = async (label, ms, fn) => {
      try { return await Promise.race([fn(), new Promise((_, rej) => setTimeout(() => rej(new Error('sem resposta ao fim de ' + ms / 1000 + 's')), ms))]); }
      catch (err) { throw new Error(label + ': ' + (err?.message || err)); }
    };

    box.insertAdjacentHTML('beforeend', `<details style="margin-top:12px"><summary class="small">Diagnóstico</summary><pre class="small" id="pushdiag" style="white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0 0"></pre></details>`);
    (async () => {
      const ua = navigator.userAgent, ch = (ua.match(/(Chrome|SamsungBrowser|Firefox|Edg)\/[\d.]+/) || [''])[0];
      const lines = [
        'versão ' + APP_VERSION,
        'endereço ' + location.origin,
        'permissão ' + Notification.permission,
        'instalada ' + isStandalone(),
        'navegador ' + ch + (/; wv\)/.test(ua) ? ' (WebView)' : ''),
        'service worker ' + (navigator.serviceWorker.controller ? 'ativo' : 'sem controlo'),
        'push ' + ('PushManager' in window),
      ];
      try { lines.push('estado do registo ' + await reg.pushManager.permissionState({ userVisibleOnly: true })); } catch (er) { lines.push('estado do registo erro: ' + er.message); }
      const el = document.getElementById('pushdiag'); if (el) el.textContent = lines.join('\n');
    })();
    document.getElementById('pushOn').onclick = async e => {
      const btn = e.target; btn.disabled = true;
      document.getElementById('pusherr').hidden = true;
      try {
        const perm = await Promise.race([Notification.requestPermission(), new Promise(r => setTimeout(() => r('sem-resposta'), 8000))]);
        if (perm === 'denied') { toast('Notificações bloqueadas para esta app'); return renderPush(); }
        const { data: key, error: ke } = await step('2 chave do servidor', 10000, () => sb.rpc('push_public_key'));
        if (ke) throw new Error('2 chave do servidor: ' + errMsg(ke));
        if (!key) throw new Error('2 chave do servidor: ainda não configurada (falta o push-configurar.sql)');
        const s = sub ?? await step('3 registar no serviço de notificações do telemóvel' + (perm === 'sem-resposta' ? ' (o pedido de permissão não apareceu)' : ''), 20000, () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToU8(key) }));
        const j = s.toJSON();
        const { error } = await step('4 guardar no servidor', 10000, () => sb.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_prefs: { dinner: true, poll: true, chat: true } }));
        if (error) throw new Error('4 guardar no servidor: ' + errMsg(error));
        toast('Notificações ativadas');
      } catch (err) { btn.disabled = false; showErr(err.message || String(err)); return; }
      renderPush();
    };
    return;
  }
  box.innerHTML = `${head}<p class="small" style="margin:0 0 6px">Ativas neste aparelho. Escolhe o que queres receber:</p>
    ${PUSH_KINDS.map(([k, label]) => `<div class="switchrow"><span>${label}</span><label class="switch" style="margin:0"><input type="checkbox" data-pk="${k}" ${prefs[k] !== false ? 'checked' : ''}><span></span></label></div>`).join('')}
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn ghost" id="pushTest" style="flex:1">Enviar teste</button>
      <button class="btn ghost" id="pushOff" style="flex:1;margin-top:0">Desativar</button></div>`;
  box.querySelectorAll('[data-pk]').forEach(c => c.onchange = async () => {
    const next = { ...prefs }; box.querySelectorAll('[data-pk]').forEach(x => next[x.dataset.pk] = x.checked);
    const { error } = await sb.from('push_subscriptions').update({ prefs: next }).eq('endpoint', sub.endpoint);
    if (error) { toast(errMsg(error)); return renderPush(); }
    prefs = next; toast('Guardado');
  });
  document.getElementById('pushTest').onclick = async () => {
    const { error } = await sb.rpc('push_test');
    toast(error ? errMsg(error) : 'Teste enviado. Pode demorar alguns segundos.');
  };
  document.getElementById('pushOff').onclick = async () => {
    await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    try { await sub.unsubscribe(); } catch {}
    toast('Notificações desativadas neste aparelho'); renderPush();
  };
}
// ao terminar sessão, este aparelho deixa de receber avisos desta conta
async function pushLogout() {
  try {
    if (!pushSupported()) return;
    const sub = await (await swReady()).pushManager.getSubscription();
    if (sub) await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  } catch {}
}

// ---------- grupo e admin ----------
async function viewGroup() {
  const main = $main();
  await Promise.all([loadMembers(), loadProfile(), loadRoster()]);
  const admin = S.profile.is_admin;
  let invites = [];
  if (admin) {
    const { data } = await sb.from('invites').select('token, expires_at, invite_uses(user_id)')
      .eq('revoked', false).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false });
    invites = data ?? [];
  }
  const installHint = !isStandalone() ? `<div class="card install"><h2>Instalar no telemóvel</h2><p class="small" style="margin:6px 0 0">${
    isIOS() ? 'No Safari, toca em Partilhar e depois em "Adicionar ao ecrã principal".'
            : 'No Chrome, abre o menu (⋮) e escolhe "Instalar aplicação" ou "Adicionar ao ecrã principal".'}</p></div>` : '';
  main.innerHTML = `${installHint}
    <div class="card"><div class="me">
        <label class="me-photo" title="Mudar foto">${avatar(S.profile.avatar_url, S.profile.username, 72)}<span class="me-edit">✎</span>
          <input type="file" id="photo" accept="image/*" class="hidden"></label>
        <div><div class="small">Sessão iniciada como</div><h2>${esc(S.profile.username)}${admin ? ' · Admin' : ''}</h2>
          <button class="link" id="photoBtn" style="padding-left:0">${S.profile.avatar_url ? 'Mudar foto de perfil' : 'Pôr foto de perfil'}</button>
          ${S.profile.avatar_url ? '<button class="link red" id="photoDel">Remover</button>' : ''}</div></div>
      <button class="btn ghost" id="out" style="margin-top:12px">Terminar sessão</button></div>
    <div class="card" id="pushcard"><h2 style="margin-bottom:4px">Notificações</h2><p class="small" style="margin:0">A verificar…</p></div>
    ${admin ? `<div class="card"><h2>Convidar</h2>
      <p class="small">Cada link pode ser usado por várias pessoas durante 7 dias. Podes cancelá-lo antes, se for preciso.</p>
      <button class="btn" id="inv">Gerar e partilhar link de convite</button>
      ${invites.map(i => `<div class="invite"><span class="small">Ativo até ${new Date(i.expires_at).toLocaleDateString('pt-PT')} · ${i.invite_uses.length} ${i.invite_uses.length === 1 ? 'pessoa entrou' : 'pessoas entraram'}</span>
        <button class="link" data-share="${i.token}">Partilhar</button><button class="link red" data-revoke="${i.token}">Cancelar</button></div>`).join('')}
    </div>` : ''}
    <div class="card"><h2 style="margin-bottom:4px">Membros do grupo (${S.roster.length})</h2>
      <p class="small" style="margin:0 0 8px">${admin ? 'As presenças contam por membro. Liga cada conta ao seu membro para essa pessoa poder marcar a própria presença.' : 'As presenças contam por membro.'}</p>
      ${S.roster.map(m => {
        const acc = S.members.find(p => p.id === m.user_id);
        const free = S.members.filter(p => p.id === m.user_id || !S.roster.some(r => r.user_id === p.id));
        return `<div class="member"><div class="mrow">${memberAvatar(m, 36)}<div>${m.founder ? '⚜️ ' : ''}${esc(m.name)}<div class="small">${m.founder ? 'Fundador · ' : ''}${acc ? 'Conta: ' + esc(acc.username) : 'Sem conta ligada'}</div>
          ${admin ? `<label class="small" style="display:flex;align-items:center;gap:6px;margin:6px 0 0;font-weight:600"><input type="checkbox" data-founder="${m.id}" ${m.founder ? 'checked' : ''} style="width:18px;height:18px;margin:0"> Fundador</label>` : ''}</div></div>
          ${admin ? `<div style="display:flex;gap:4px;align-items:center"><select data-link="${m.id}" aria-label="Conta de ${esc(m.name)}" style="max-width:130px;padding:8px;border:1px solid var(--line);border-radius:10px;background:#fff;font-size:15px">
            <option value="">Sem conta</option>${free.map(p => `<option value="${p.id}" ${p.id === m.user_id ? 'selected' : ''}>${esc(p.username)}</option>`).join('')}</select>
            <button class="link red" data-delm="${m.id}" aria-label="Remover ${esc(m.name)}">✕</button></div>` : ''}</div>`;
      }).join('')}
      ${admin ? '<button class="btn ghost" id="addm" style="margin-top:12px">+ Adicionar membro</button>' : ''}
    </div>
    <div class="card"><h2 style="margin-bottom:8px">Contas (${S.members.length})</h2>
      ${S.members.map(m => `<div class="member"><div class="mrow">${avatar(m.avatar_url, m.username, 36)}<div>${esc(m.username)}${m.is_admin ? '<div class="small">Admin</div>' : ''}</div></div>
        ${admin && m.id !== S.profile.id ? `<label class="switch" style="margin:0" aria-label="Admin ${esc(m.username)}"><input type="checkbox" data-admin="${m.id}" ${m.is_admin ? 'checked' : ''}><span></span></label>` : ''}</div>`).join('')}
    </div>
    <p class="small" style="text-align:center;margin:18px 0 0">Versão ${APP_VERSION}</p>`;
  document.getElementById('out').onclick = async () => { await pushLogout(); sb.auth.signOut(); };
  renderPush();
  const photo = document.getElementById('photo');
  document.getElementById('photoBtn').onclick = () => photo.click();
  photo.onchange = async () => {
    const f = photo.files?.[0]; photo.value = ''; if (!f) return;
    const blob = await cropPhoto(f);
    if (!blob) return;
    toast('A enviar a foto…');
    try { await uploadAvatar(blob); toast('Foto atualizada'); } catch (e) { toast('Não foi possível usar esta foto: ' + errMsg(e)); }
    viewGroup();
  };
  const del = document.getElementById('photoDel');
  if (del) del.onclick = async () => {
    if (!confirm('Remover a tua foto de perfil?')) return;
    await sb.storage.from('avatars').remove([`${S.profile.id}/avatar.jpg`]);
    await sb.rpc('set_my_avatar', { p_url: null });
    S.profile.avatar_url = null; viewGroup();
  };
  if (!admin) return;
  document.getElementById('inv').onclick = async () => {
    const { data, error } = await sb.rpc('create_invite');
    if (error) return toast(errMsg(error));
    await share(data); viewGroup();
  };
  document.getElementById('addm').onclick = async () => {
    const name = prompt('Nome do novo membro:')?.trim();
    if (!name) return;
    const { error } = await sb.from('members').insert({ name });
    if (error) toast(error.code === '23505' ? 'Já existe um membro com esse nome.' : errMsg(error)); viewGroup();
  };
  main.querySelectorAll('[data-founder]').forEach(c => c.onchange = async () => {
    const { error } = await sb.from('members').update({ founder: c.checked }).eq('id', +c.dataset.founder);
    if (error) toast(errMsg(error)); viewGroup();
  });
  main.querySelectorAll('[data-link]').forEach(sel => sel.onchange = async () => {
    const { error } = await sb.from('members').update({ user_id: sel.value || null }).eq('id', +sel.dataset.link);
    if (error) toast(errMsg(error)); else toast('Ligação guardada'); viewGroup();
  });
  main.querySelectorAll('[data-delm]').forEach(b => b.onclick = async () => {
    const m = S.roster.find(r => r.id === +b.dataset.delm);
    if (!confirm(`Remover ${m.name}? As presenças deste membro também são apagadas.`)) return;
    await sb.from('members').delete().eq('id', m.id); viewGroup();
  });
  main.querySelectorAll('[data-share]').forEach(b => b.onclick = () => share(b.dataset.share));
  main.querySelectorAll('[data-revoke]').forEach(b => b.onclick = async () => {
    if (!confirm('Cancelar este link? Quem ainda não criou conta já não o vai poder usar.')) return;
    const { error } = await sb.from('invites').update({ revoked: true }).eq('token', b.dataset.revoke);
    if (error) toast(errMsg(error)); viewGroup();
  });
  main.querySelectorAll('[data-admin]').forEach(c => c.onchange = async () => {
    const m = S.members.find(x => x.id === c.dataset.admin);
    const q = c.checked ? `Tornar ${m.username} admin? Vai poder criar convites e gerir admins.` : `Retirar admin a ${m.username}?`;
    if (!confirm(q)) { c.checked = !c.checked; return; }
    const { error } = await sb.rpc('set_admin', { p_user: m.id, p_admin: c.checked });
    if (error) toast(errMsg(error)); viewGroup();
  });
}

async function share(token) {
  const url = `${location.origin}${location.pathname}#signup/${token}`;
  const text = 'Junta-te aos Tasqueiros! Abre este link para criares conta (válido 7 dias):';
  if (navigator.share) { try { await navigator.share({ title: 'Os Tasqueiros', text, url }); return; } catch { /* cancelado */ } }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Link copiado. Cola-o no WhatsApp.'); }
  catch { prompt('Copia este link:', url); }
}

// ---------- arranque ----------
async function route() {
  const token = inviteToken();
  if (!S.session) return token ? renderSignup(token) : renderLogin();
  if (!S.profile) await loadProfile();
  if (!S.profile) return renderLogin('Não foi possível carregar o teu perfil.');
  if (token) history.replaceState(null, '', location.pathname);
  renderShell();
}

let booted = false;
sb.auth.onAuthStateChange((event, session) => {
  const changed = !booted || (session?.user.id ?? null) !== (S.session?.user.id ?? null);
  booted = true;
  S.session = session;
  if (changed) { if (!session) stopChatWatch(); S.profile = null; setTimeout(route, 0); }
});
window.addEventListener('hashchange', () => { if (!S.session) route(); });

// Atualizações: procura versão nova ao abrir e sempre que a app volta ao ecrã; quando há, recarrega sozinha.
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true; location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 30 * 60 * 1000);
  }).catch(() => {});
}
