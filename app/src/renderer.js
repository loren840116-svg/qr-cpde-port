// ─── STATE ────────────────────────────────────────────────────────────────────
let settings    = {};
let logoFileUrl = null;
let trelloBoards= null;
let rows        = [];

// ─── INIT ─────────────────────────────────────────────────────────────────────
(async () => {
  settings = await window.api.getSettings();
  updateHeaderPills();
  updateTokenLink();
  updateTrackingUI();
})();

function updateHeaderPills() {
  const pill = document.getElementById('server-pill');
  if (settings.serverUrl && settings.serverKey) {
    pill.textContent = '● Tracking ON';
    pill.className   = 'pill pill-on';
  } else {
    pill.textContent = '○ No tracking';
    pill.className   = 'pill';
  }
}

function updateTokenLink() {
  const key  = settings.trelloKey || '';
  const link = document.getElementById('gen-token-link');
  link.onclick = (e) => {
    e.preventDefault();
    if (key) extLink(`https://trello.com/1/authorize?expiration=never&scope=read,write&response_type=token&key=${key}`);
    else toast('Enter your Trello API Key first', 'err');
  };
}

// ─── TABS ─────────────────────────────────────────────────────────────────────
function switchTab(tab) {
  ['generate','verify','analytics'].forEach((t, i) => {
    document.querySelectorAll('.tab-btn')[i].classList.toggle('active', t === tab);
    document.getElementById('panel-' + t).classList.toggle('active', t === tab);
  });
  if (tab === 'analytics') loadAnalytics();
}

// ─── SETTINGS ─────────────────────────────────────────────────────────────────
function openSettings() {
  document.getElementById('s-trello-key').value   = settings.trelloKey   || '';
  document.getElementById('s-trello-token').value = settings.trelloToken || '';
  document.getElementById('s-server-url').value   = settings.serverUrl   || '';
  document.getElementById('s-server-key').value   = settings.serverKey   || '';
  document.getElementById('settings-status').textContent = '';
  document.getElementById('settings-overlay').classList.remove('hidden');
}
function closeSettings() { document.getElementById('settings-overlay').classList.add('hidden'); }
function overlayClick(e) { if (e.target.id === 'settings-overlay') closeSettings(); }

async function saveSettings() {
  settings = {
    trelloKey:   document.getElementById('s-trello-key').value.trim(),
    trelloToken: document.getElementById('s-trello-token').value.trim(),
    serverUrl:   document.getElementById('s-server-url').value.trim().replace(/\/$/, ''),
    serverKey:   document.getElementById('s-server-key').value.trim(),
  };
  await window.api.saveSettings(settings);
  trelloBoards = null;
  updateHeaderPills();
  updateTokenLink();
  updateTrackingUI();
  closeSettings();
  toast('Settings saved', 'ok');
}

async function testConnections() {
  const el = document.getElementById('settings-status');
  el.style.color = 'var(--muted)'; el.textContent = 'Testing…';
  const msgs = [];

  // Trello
  const tk = document.getElementById('s-trello-key').value.trim();
  const tt = document.getElementById('s-trello-token').value.trim();
  if (tk && tt) {
    try {
      const r = await fetch(`https://api.trello.com/1/members/me?key=${tk}&token=${tt}&fields=fullName`);
      if (r.ok) { const d = await r.json(); msgs.push(`✓ Trello: ${d.fullName}`); }
      else msgs.push('✕ Trello: invalid credentials');
    } catch { msgs.push('✕ Trello: network error'); }
  }

  // Server
  const su = document.getElementById('s-server-url').value.trim().replace(/\/$/, '');
  const sk = document.getElementById('s-server-key').value.trim();
  if (su && sk) {
    try {
      const r = await fetch(`${su}/api/stats`, { headers: { 'x-api-key': sk } });
      if (r.ok) msgs.push('✓ Tracking server: connected');
      else msgs.push('✕ Tracking server: auth failed');
    } catch { msgs.push('✕ Tracking server: unreachable'); }
  }

  if (!msgs.length) { el.style.color = 'var(--muted)'; el.textContent = 'Nothing to test — fill in credentials first'; return; }
  el.style.color = msgs.every(m => m.startsWith('✓')) ? 'var(--success)' : 'var(--error)';
  el.textContent = msgs.join('  ·  ');
}

function extLink(url) { window.api.openExternal(url); }

// ─── GENERATE ─────────────────────────────────────────────────────────────────
document.getElementById('logo-drop').addEventListener('click', async () => {
  const r = await window.api.pickLogo();
  if (!r) return;
  logoFileUrl = r.fileUrl;
  document.getElementById('logo-drop-inner').innerHTML =
    `<img src="${r.fileUrl}" class="logo-thumb"><div class="drop-text">${r.name}</div>`;
});

function clearLogo() {
  logoFileUrl = null;
  document.getElementById('logo-drop-inner').innerHTML =
    `<div class="drop-icon">🖼</div><div class="drop-text">Click to upload logo</div>`;
}

function onUrlInput() { updateTrackingUrlPreview(); }

function updateTrackingUI() {
  const hasServer = !!(settings.serverUrl && settings.serverKey);
  const badge = document.getElementById('server-status-badge');
  const cb    = document.getElementById('enable-tracking');
  if (hasServer) {
    badge.textContent = 'Server connected';
    badge.className   = 'badge badge-ok';
    cb.disabled       = false;
  } else {
    badge.textContent = 'No server configured';
    badge.className   = 'badge badge-idle';
    cb.checked        = false;
    cb.disabled       = true;
    document.getElementById('tracking-url-preview').classList.add('hidden');
  }
}

function onTrackingToggle() { updateTrackingUrlPreview(); }

function updateTrackingUrlPreview() {
  const cb       = document.getElementById('enable-tracking');
  const preview  = document.getElementById('tracking-url-preview');
  const urlText  = document.getElementById('tracking-url-text');
  const inputUrl = document.getElementById('gen-url').value.trim();

  if (!cb.checked || !inputUrl || !settings.serverUrl) {
    preview.classList.add('hidden'); return;
  }
  const client  = extractDomain(inputUrl);
  const creator = extractCreator(inputUrl);
  if (client && creator) {
    urlText.textContent = `${settings.serverUrl}/${client}/${creator}`;
    preview.classList.remove('hidden');
  } else {
    preview.classList.add('hidden');
  }
}

async function generateQR() {
  const originalUrl = document.getElementById('gen-url').value.trim();
  if (!originalUrl) { toast('Please enter a URL first', 'err'); return; }

  const dark    = document.getElementById('qr-dark').value;
  const light   = document.getElementById('qr-light').value;
  const logoBgC = document.getElementById('logo-bg').value;
  const canvas  = document.getElementById('qr-canvas');
  const useTracking = document.getElementById('enable-tracking').checked && settings.serverUrl && settings.serverKey;

  let qrUrl = originalUrl;

  // Create tracked link on server if enabled
  if (useTracking) {
    const client  = extractDomain(originalUrl);
    const creator = extractCreator(originalUrl);
    if (!client || !creator) {
      toast('Cannot extract client/creator from URL for tracking', 'err');
    } else {
      try {
        const slug = `${client}/${creator}`;
        const res  = await fetch(`${settings.serverUrl}/api/links`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': settings.serverKey },
          body:    JSON.stringify({ slug, targetUrl: originalUrl, creator, client }),
        });
        if (res.ok) {
          qrUrl = `${settings.serverUrl}/${slug}`;
          toast(`✓ Tracked link created: /${slug}`, 'ok');
        } else {
          toast('Could not create tracked link — using original URL', 'err');
        }
      } catch (e) {
        toast('Server error: ' + e.message + ' — using original URL', 'err');
      }
    }
  }

  try {
    await QRCode.toCanvas(canvas, qrUrl, {
      errorCorrectionLevel: 'H', width: 300, margin: 2,
      color: { dark, light }
    });
    if (logoFileUrl) await overlayLogo(canvas, logoFileUrl, logoBgC);

    document.getElementById('gen-placeholder').classList.add('hidden');
    document.getElementById('preview-wrap').classList.remove('hidden');
    document.getElementById('dl-btn').classList.remove('hidden');
  } catch (e) {
    toast('Generate failed: ' + e.message, 'err');
  }
}

function overlayLogo(canvas, logoSrc, bgColor) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext('2d');
      const ls  = canvas.width * 0.26;
      const x   = (canvas.width  - ls) / 2;
      const y   = (canvas.height - ls) / 2;
      const pad = 10, r = 8;
      ctx.beginPath();
      ctx.moveTo(x-pad+r, y-pad); ctx.lineTo(x+ls+pad-r, y-pad);
      ctx.arcTo(x+ls+pad, y-pad, x+ls+pad, y-pad+r, r);
      ctx.lineTo(x+ls+pad, y+ls+pad-r);
      ctx.arcTo(x+ls+pad, y+ls+pad, x+ls+pad-r, y+ls+pad, r);
      ctx.lineTo(x-pad+r, y+ls+pad);
      ctx.arcTo(x-pad, y+ls+pad, x-pad, y+ls+pad-r, r);
      ctx.lineTo(x-pad, y-pad+r);
      ctx.arcTo(x-pad, y-pad, x-pad+r, y-pad, r);
      ctx.closePath();
      ctx.fillStyle = bgColor; ctx.fill();
      ctx.drawImage(img, x, y, ls, ls);
      resolve();
    };
    img.onerror = reject;
    img.src = logoSrc;
  });
}

async function downloadQR() {
  const canvas = document.getElementById('qr-canvas');
  let slug = 'qr-code';
  try {
    const parts = new URL(document.getElementById('gen-url').value).pathname.split('/').filter(Boolean);
    if (parts.length) slug = parts[parts.length - 1];
  } catch {}
  const saved = await window.api.saveQr({ defaultName: slug + '.png', base64: canvas.toDataURL('image/png') });
  if (saved) toast('✓ Saved: ' + saved, 'ok');
}

// ─── VERIFY & SYNC ────────────────────────────────────────────────────────────
async function pickFiles() {
  const files = await window.api.pickQrFiles();
  if (!files.length) return;
  document.getElementById('results-section').classList.remove('hidden');
  for (const file of files) await processFile(file);
}

async function processFile({ path: filePath, name, fileUrl }) {
  const id  = `r_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const row = { id, filePath, name, fileUrl, decoded: null, resolved: null, client: null, creator: null, board: null, card: null, synced: false };
  rows.push(row);
  const tr = document.createElement('tr'); tr.id = 'row-' + id;
  document.getElementById('results-tbody').appendChild(tr);
  renderRow(row, 'loading');

  row.decoded = await window.api.decodeQr(filePath);
  if (!row.decoded) { renderRow(row, 'done'); return; }

  renderRow(row, 'resolving');
  row.resolved = await window.api.resolveUrl(row.decoded);
  row.client   = extractDomain(row.resolved);
  row.creator  = extractCreator(row.resolved);

  renderRow(row, 'matching');
  try {
    if (!trelloBoards) {
      const r = await fetch(`https://api.trello.com/1/members/me/boards?key=${settings.trelloKey}&token=${settings.trelloToken}&fields=name,id`);
      if (!r.ok) throw new Error('Trello auth failed');
      trelloBoards = await r.json();
    }
    if (row.client)
      row.board = trelloBoards.find(b => b.name.toLowerCase().includes(row.client.toLowerCase())) || null;
    if (row.board && row.creator) {
      const r2 = await fetch(`https://api.trello.com/1/boards/${row.board.id}/cards?key=${settings.trelloKey}&token=${settings.trelloToken}&fields=name,id`);
      const cards = await r2.json();
      row.card = cards.find(c => c.name.toLowerCase().includes(row.creator.toLowerCase())) || null;
    }
  } catch (e) { console.error('[Trello]', e.message); }
  renderRow(row, 'done');
}

function renderRow(row, state) {
  const tr = document.getElementById('row-' + row.id); if (!tr) return;
  const loading = state === 'loading', done = state === 'done';
  let status;
  if (!done) status = `<span class="spin"></span><span style="font-size:10px;color:var(--muted);margin-left:5px">${state==='resolving'?'Resolving…':state==='matching'?'Matching…':''}</span>`;
  else if (!row.decoded) status = '<span class="badge badge-err">Decode failed</span>';
  else if (!row.card)    status = '<span class="badge badge-warn">No card match</span>';
  else if (row.synced)   status = '<span class="badge badge-ok">✓ Synced</span>';
  else                   status = '<span class="badge badge-idle">Ready</span>';

  tr.innerHTML = `
    <td><img src="${row.fileUrl}" class="qr-thumb"></td>
    <td class="mono cell-sm" title="${esc(row.name)}">${esc(trunc(row.name,20))}</td>
    <td class="mono cell-url" title="${esc(row.decoded||'')}">${loading?'<span class="spin"></span>':(row.decoded?esc(trunc(row.decoded,28)):'—')}</td>
    <td class="mono cell-url" title="${esc(row.resolved||'')}">${row.resolved&&row.resolved!==row.decoded?esc(trunc(row.resolved,28)):'<span style="color:var(--muted)">—</span>'}</td>
    <td>${row.client?`<span class="badge badge-warn">${esc(row.client)}</span>`:'<span class="badge badge-idle">—</span>'}</td>
    <td class="mono">${row.creator||'—'}</td>
    <td>${row.board?`<span class="badge badge-ok"><span class="dot dot-ok"></span>${esc(trunc(row.board.name,16))}</span>`:'<span class="badge badge-idle">—</span>'}</td>
    <td>${row.card?`<span class="badge badge-ok"><span class="dot dot-ok"></span>${esc(trunc(row.card.name,16))}</span>`:row.board?'<span class="badge badge-err">Not found</span>':'<span class="badge badge-idle">—</span>'}</td>
    <td id="status-${row.id}">${status}</td>
    <td id="action-${row.id}">${done&&row.card&&!row.synced?`<button class="btn btn-secondary btn-sm" onclick="syncRow('${row.id}')">↑ Sync</button>`:''}</td>`;
}

async function syncRow(id) {
  const row = rows.find(r => r.id === id); if (!row || !row.card || row.synced) return;
  const se = document.getElementById('status-' + id), ae = document.getElementById('action-' + id);
  if (se) se.innerHTML = '<span class="spin"></span>';
  if (ae) ae.innerHTML = '';
  try {
    const buffer   = await window.api.readFile(row.filePath);
    const mime     = /\.jpe?g$/i.test(row.name) ? 'image/jpeg' : 'image/png';
    const formData = new FormData();
    formData.append('key',   settings.trelloKey);
    formData.append('token', settings.trelloToken);
    formData.append('file',  new Blob([buffer], { type: mime }), row.name);
    formData.append('name',  row.name);
    const res = await fetch(`https://api.trello.com/1/cards/${row.card.id}/attachments`, { method: 'POST', body: formData });
    if (res.ok) { row.synced = true; renderRow(row, 'done'); toast(`✓ Attached to "${row.card.name}"`, 'ok'); }
    else { const e = await res.json().catch(() => ({})); throw new Error(e.message || `HTTP ${res.status}`); }
  } catch (e) {
    if (se) se.innerHTML = '<span class="badge badge-err">Failed</span>';
    if (ae) ae.innerHTML = `<button class="btn btn-secondary btn-sm" onclick="syncRow('${id}')">Retry</button>`;
    toast('Sync failed: ' + e.message, 'err');
  }
}

async function syncAll() {
  const pending = rows.filter(r => r.card && !r.synced);
  if (!pending.length) { toast('No rows ready to sync', 'err'); return; }
  document.getElementById('sync-all-btn').disabled = true;
  for (const row of pending) await syncRow(row.id);
  document.getElementById('sync-all-btn').disabled = false;
}

function clearResults() {
  rows = [];
  document.getElementById('results-tbody').innerHTML = '';
  document.getElementById('results-section').classList.add('hidden');
}

// ─── ANALYTICS ────────────────────────────────────────────────────────────────
async function loadAnalytics() {
  if (!settings.serverUrl || !settings.serverKey) {
    document.getElementById('analytics-no-server').classList.remove('hidden');
    document.getElementById('analytics-table-wrap').classList.add('hidden');
    document.getElementById('analytics-empty').classList.add('hidden');
    return;
  }
  document.getElementById('analytics-no-server').classList.add('hidden');

  const headers = { 'x-api-key': settings.serverKey };

  // Summary stats
  try {
    const r    = await fetch(`${settings.serverUrl}/api/stats`, { headers });
    if (r.ok) {
      const s = await r.json();
      document.getElementById('stat-total-links').textContent  = s.totalLinks.toLocaleString();
      document.getElementById('stat-total-clicks').textContent = s.totalClicks.toLocaleString();
      document.getElementById('stat-today').textContent        = s.today.toLocaleString();
      document.getElementById('stat-week').textContent         = s.thisWeek.toLocaleString();
    }
  } catch {}

  // Links table
  try {
    const r = await fetch(`${settings.serverUrl}/api/links`, { headers });
    if (!r.ok) throw new Error('Failed to load links');
    const links = await r.json();

    if (!links.length) {
      document.getElementById('analytics-empty').classList.remove('hidden');
      document.getElementById('analytics-table-wrap').classList.add('hidden');
      return;
    }

    document.getElementById('analytics-empty').classList.add('hidden');
    document.getElementById('analytics-table-wrap').classList.remove('hidden');

    // Load per-link stats (last 7 days sparklines)
    const statsMap = {};
    await Promise.all(links.map(async l => {
      try {
        const sr = await fetch(`${settings.serverUrl}/api/links/${l.id}/stats`, { headers });
        if (sr.ok) statsMap[l.id] = await sr.json();
      } catch {}
    }));

    const tbody = document.getElementById('analytics-tbody');
    tbody.innerHTML = links.map(l => {
      const stats   = statsMap[l.id];
      const last7   = stats?.last7 || [];
      const spark   = buildSparkline(last7);
      const lastClick = l.last_click
        ? new Date(l.last_click).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
        : '—';
      return `
        <tr>
          <td class="mono">${esc(l.creator || trunc(l.slug, 20))}</td>
          <td><span class="badge badge-warn">${esc(l.client || '—')}</span></td>
          <td class="mono cell-url" title="${esc(l.target_url)}">${esc(trunc(l.target_url, 30))}</td>
          <td><span class="click-count">${l.click_count ?? 0}</span></td>
          <td>${spark}</td>
          <td class="mono" style="font-size:11px;color:var(--muted)">${lastClick}</td>
          <td>
            <button class="btn btn-secondary btn-sm" onclick="extLink('${esc(settings.serverUrl)}/${esc(l.slug)}')">Test Link</button>
          </td>
        </tr>`;
    }).join('');
  } catch (e) {
    toast('Analytics error: ' + e.message, 'err');
  }
}

function buildSparkline(data) {
  if (!data.length) return '<span style="color:var(--muted);font-size:11px">No data</span>';
  const max   = Math.max(...data.map(d => d.clicks), 1);
  const W     = 84, H = 28, barW = 10, gap = 2;
  const bars  = data.map((d, i) => {
    const h  = Math.max(2, Math.round((d.clicks / max) * (H - 4)));
    const x  = i * (barW + gap);
    const y  = H - h;
    const cl = d.clicks > 0 ? '#f5a623' : '#28282f';
    return `<rect x="${x}" y="${y}" width="${barW}" height="${h}" fill="${cl}" rx="2" title="${d.date}: ${d.clicks}"/>`;
  }).join('');
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block">${bars}</svg>`;
}

// ─── UTILS ────────────────────────────────────────────────────────────────────
function extractDomain(url) {
  try { return new URL(url).hostname.replace('www.','').split('.')[0] || null; } catch { return null; }
}
function extractCreator(url) {
  try { const p = new URL(url).pathname.split('/').filter(Boolean); return p.length ? p[p.length-1] : null; } catch { return null; }
}
function trunc(s, n) { return s && s.length > n ? s.slice(0,n)+'…' : (s||''); }
function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

let _tt;
function toast(msg, type='ok') {
  const el = document.getElementById('toast');
  el.textContent = msg; el.className = `show ${type}`;
  clearTimeout(_tt); _tt = setTimeout(() => el.className='', 3400);
}
