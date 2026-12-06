'use strict';
const { app, BrowserWindow, Menu, Notification, clipboard, dialog, ipcMain, nativeImage, nativeTheme, screen, session, shell, net } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const media = require('./media');

const TARGET_URL =
  'https://script.google.com/macros/s/AKfycbycqOT1PR3s36QSPw6upN8OSfbQdrsjqlYKj3z89prwyFNvXap3W65BlnxrrLedSBq6/exec';
const REPO = 'Fahmixcz/DEUA';
const TAG_PREFIX = 'win-v';
const MAKS_BERKAS = 60 * 1024 * 1024;
const TINGGI_BAR = 36;   // tinggi bar judul kustom (px)

let win = null;
let crashTimes = [];
let lastNotif = { key: '', at: 0 };
let temaWin = null;   // warna tema terakhir dari web: { bg, ink, aksen, gelap }

function warnaBawaan() {
  return nativeTheme.shouldUseDarkColors
    ? { bg: '#0f172a', ink: '#e2e8f0', aksen: '', gelap: true }
    : { bg: '#f8fafc', ink: '#0f172a', aksen: '', gelap: false };
}

// ---------- Bar judul kustom ----------
let ikonBar = '';
function dataIkon() {
  if (ikonBar) return ikonBar;
  try { ikonBar = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 36, height: 36 }).toDataURL(); } catch (e) {}
  return ikonBar;
}

function skripBar() {
  return `(function () {
    if (document.getElementById('deua-titlebar')) return;
    var css = document.createElement('style');
    css.id = 'deua-titlebar-css';
    css.textContent = '#deua-titlebar{position:fixed;top:0;left:0;right:0;height:${TINGGI_BAR}px;z-index:2147483647;display:flex;align-items:center;gap:9px;padding:0 150px 0 12px;box-sizing:border-box;' +
      'background:var(--deua-bar-bg,#0f172a);color:var(--deua-bar-ink,#e2e8f0);border-bottom:1px solid var(--deua-bar-line,rgba(128,128,128,.2));' +
      'font:700 12px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;letter-spacing:.14em;-webkit-app-region:drag;-webkit-user-select:none;user-select:none;transition:background .3s,color .3s}' +
      '#deua-titlebar img{width:18px;height:18px;border-radius:5px;pointer-events:none}' +
      '#deua-titlebar i{width:6px;height:6px;border-radius:50%;background:var(--deua-bar-accent,#38bdf8);margin-left:2px;pointer-events:none;box-shadow:0 0 8px var(--deua-bar-accent,#38bdf8)}';
    (document.head || document.documentElement).appendChild(css);
    var bar = document.createElement('div');
    bar.id = 'deua-titlebar';
    bar.innerHTML = '<img alt="" src="' + ${JSON.stringify(dataIkon())} + '"><span>DEUA</span><i></i>';
    document.documentElement.appendChild(bar);
  })();`;
}

function terapkanTema() {
  const t = temaWin || warnaBawaan();
  if (!win || win.isDestroyed()) return;
  try { win.setBackgroundColor(t.bg); } catch (e) {}
  try { win.setTitleBarOverlay({ color: t.bg, symbolColor: t.ink, height: TINGGI_BAR }); } catch (e) {}
  try { nativeTheme.themeSource = t.gelap ? 'dark' : 'light'; } catch (e) {}
  const wc = win.webContents;
  if (wc.isDestroyed() || !/^https:\/\/script\.google\.com\//.test(wc.getURL())) return;
  const aksen = t.aksen || '#38bdf8';
  wc.executeJavaScript(
    `(function(){var s=document.documentElement.style;s.setProperty('--deua-bar-bg',${JSON.stringify(t.bg)});s.setProperty('--deua-bar-ink',${JSON.stringify(t.ink)});s.setProperty('--deua-bar-accent',${JSON.stringify(aksen)});s.setProperty('--deua-bar-line',${JSON.stringify(t.gelap ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.08)')});})();`,
    false
  ).catch(() => {});
}

function pasangBar(wc) {
  try {
    if (!wc || wc.isDestroyed() || !/^https:\/\/script\.google\.com\//.test(wc.getURL())) return;
    wc.executeJavaScript(skripBar(), false).then(terapkanTema).catch(() => {});
  } catch (e) {}
}

const bukaLuar = media.bukaLuar;

function tampilkanError() {
  if (!win || win.isDestroyed()) return;
  win.loadFile(path.join(__dirname, 'error.html'), { query: { u: TARGET_URL } }).catch(() => {});
}

// ---------- Fungsi yang dipanggil web (lewat preload) ----------
const HANDLER = {
  sesi(aktif, jenis, judul) {
    media.aturSesi(win, !!aktif, jenis, judul);
  },
  notify(title, body) {
    if (!Notification.isSupported()) return;
    const t = String(title || 'DEUA').slice(0, 120);
    const b = String(body || '').slice(0, 500);
    const now = Date.now();
    if (lastNotif.key === t + '|' + b && now - lastNotif.at < 8000) return;   // cegah notifikasi dobel
    lastNotif = { key: t + '|' + b, at: now };
    const n = new Notification({ title: t, body: b });
    n.on('click', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
    n.show();
  },
  copyText(text) {
    clipboard.writeText(String(text == null ? '' : text).slice(0, 1000000));
  },
  share(title, text, url) {
    const isi = [text, url].filter((x) => x && String(x).trim()).join('\n') || String(title || '');
    if (!isi) return;
    clipboard.writeText(isi);
    HANDLER.notify('DEUA', 'Disalin ke papan klip');
  },
  syncTheme(isDark, bg) {
    if (!win || win.isDestroyed()) return;
    if (temaWin) return;   // tema lengkap dari web sudah dipakai
    const warna = /^#[0-9a-f]{6}$/i.test(bg || '') ? bg : isDark ? '#0f172a' : '#f8fafc';
    try { win.setBackgroundColor(warna); } catch (e) {}
  },
  // Warna tema web -> bar judul, tombol jendela, dan latar jendela ikut berubah.
  temaLengkap(json) {
    let t = null;
    try { t = JSON.parse(String(json)); } catch (e) { return; }
    const hex = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : '');
    const bg = hex(t && t.bg), ink = hex(t && t.ink);
    if (!bg || !ink) return;
    temaWin = { bg, ink, aksen: hex(t.aksen), gelap: !!t.gelap };
    terapkanTema();
  },
  async saveDataUrl(dataUrl, fileName) {
    if (!win || win.isDestroyed()) return;
    const s = String(dataUrl || '');
    const koma = s.indexOf(',');
    if (!s.startsWith('data:') || koma < 0 || s.length > MAKS_BERKAS * 1.4) {
      dialog.showErrorBox('DEUA', 'Gagal menyimpan berkas.');
      return;
    }
    const header = s.slice(0, koma);
    const payload = s.slice(koma + 1);
    const bytes = /;base64/i.test(header) ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload), 'utf8');
    const nama = String(fileName || 'unduhan_deua').replace(/[\\/:*?"<>|]/g, '_').slice(0, 180);
    const hasil = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), nama) });
    if (hasil.canceled || !hasil.filePath) return;
    try {
      fs.writeFileSync(hasil.filePath, bytes);
      HANDLER.notify('DEUA', 'Berkas berhasil disimpan');
    } catch (e) {
      dialog.showErrorBox('DEUA', 'Gagal menyimpan berkas.');
    }
  },
};

ipcMain.on('deua:call', (event, fn, args) => {
  const frame = event.senderFrame;
  if (!win || event.sender !== win.webContents) return;   // jendela popup tidak punya akses
  if (!frame || media.tujuan(frame.url) !== 'app') return;
  if (!Object.prototype.hasOwnProperty.call(HANDLER, fn) || !Array.isArray(args)) return;
  Promise.resolve()
    .then(() => HANDLER[fn](...args))
    .catch(() => {});
});

// ---------- Pembaruan ----------
function versiAngka(v) {
  return String(v || '').replace(/^\D+/, '').split('.').map((x) => parseInt(x, 10) || 0);
}
function lebihBaru(a, b) {
  const x = versiAngka(a), y = versiAngka(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i] || 0, q = y[i] || 0;
    if (p > q) return true;
    if (p < q) return false;
  }
  return false;
}
let sudahTanya = '';
let pembaruanBerjalan = false;

async function cariRilis() {
  const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases?per_page=20`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'DEUA-Windows' },
  });
  if (!res.ok) return null;   // mis. repo privat: lewati diam-diam
  const daftar = await res.json();
  const rilis = daftar.find((r) => !r.draft && !r.prerelease && String(r.tag_name).startsWith(TAG_PREFIX));
  if (!rilis || !lebihBaru(rilis.tag_name, app.getVersion())) return null;
  const portabel = !!process.env.PORTABLE_EXECUTABLE_FILE;
  const pola = portabel ? /^DEUA-Portable-.*\.exe$/i : /^DEUA-Setup-.*\.exe$/i;
  const aset = (rilis.assets || []).find((a) => pola.test(a.name)) || null;
  return { versi: String(rilis.tag_name).slice(TAG_PREFIX.length), aset, html: rilis.html_url, portabel };
}

function tunggu(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function unduhDanPasang(info) {
  if (!info.aset) return;
  pembaruanBerjalan = true;
  const tujuan = path.join(app.getPath('temp'), 'DEUA-update', info.aset.name);
  const judulAsli = win && !win.isDestroyed() ? win.getTitle() : 'DEUA';
  try {
    fs.mkdirSync(path.dirname(tujuan), { recursive: true });
    const res = await net.fetch(info.aset.browser_download_url, { headers: { 'User-Agent': 'DEUA-Windows' } });
    if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
    const total = Number(res.headers.get('content-length')) || Number(info.aset.size) || 0;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(tujuan);
    let terunduh = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      terunduh += value.length;
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      if (total && win && !win.isDestroyed()) {
        const p = Math.min(terunduh / total, 1);
        win.setProgressBar(p);
        win.setTitle('DEUA - Mengunduh pembaruan ' + Math.round(p * 100) + '%');
      }
    }
    await new Promise((resolve, reject) => { out.on('error', reject); out.end(resolve); });

    // Periksa keutuhan berkas bila GitHub menyediakan checksum (digest sha256).
    const diharapkan = String(info.aset.digest || '').replace(/^sha256:/i, '').toLowerCase();
    if (diharapkan && diharapkan !== hash.digest('hex')) throw new Error('Checksum tidak cocok');
  } catch (e) {
    try { fs.rmSync(tujuan, { force: true }); } catch (e2) {}
    pembaruanBerjalan = false;
    if (win && !win.isDestroyed()) { win.setProgressBar(-1); win.setTitle(judulAsli); }
    const p = await dialog.showMessageBox(win, {
      type: 'warning', buttons: ['Coba Lagi', 'Tutup'], defaultId: 0, cancelId: 1,
      title: 'Pembaruan gagal', message: 'Pembaruan belum berhasil diunduh.',
      detail: 'Periksa koneksi internet Anda lalu coba lagi.',
    });
    if (p.response === 0) await unduhDanPasang(info);
    return;
  }

  if (win && !win.isDestroyed()) { win.setProgressBar(-1); win.setTitle(judulAsli); }
  pembaruanBerjalan = false;

  if (info.portabel) {   // versi portabel tidak bisa memasang diri sendiri
    const simpan = path.join(app.getPath('downloads'), info.aset.name);
    try { fs.copyFileSync(tujuan, simpan); shell.showItemInFolder(simpan); } catch (e) { shell.showItemInFolder(tujuan); }
    await dialog.showMessageBox(win, {
      type: 'info', buttons: ['OK'], title: 'Pembaruan diunduh',
      message: 'Versi ' + info.versi + ' tersimpan di folder Unduhan.',
      detail: 'Tutup DEUA, lalu jalankan berkas baru tersebut.',
    });
    return;
  }

  const pilih = await dialog.showMessageBox(win, {
    type: 'question', buttons: ['Pasang & Mulai Ulang', 'Nanti'], defaultId: 0, cancelId: 1,
    title: 'Pembaruan siap', message: 'DEUA versi ' + info.versi + ' siap dipasang.',
    detail: 'Aplikasi akan ditutup sebentar, dipasang otomatis, lalu terbuka kembali.',
  });
  if (pilih.response !== 0) return;
  try {
    spawn(tujuan, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 400);
  } catch (e) {
    shell.showItemInFolder(tujuan);
  }
}

async function cekPembaruan() {
  if (pembaruanBerjalan) return;
  try {
    const info = await cariRilis();
    if (!info || !info.aset || sudahTanya === info.versi || media.adaSesi()) return;
    // Tunggu sampai jendela terlihat supaya dialog tidak muncul di balik layar pembuka.
    for (let i = 0; i < 30 && !(win && !win.isDestroyed() && win.isVisible()); i++) await tunggu(2000);
    if (!win || win.isDestroyed()) return;
    sudahTanya = info.versi;
    HANDLER.notify('Pembaruan DEUA tersedia', 'Versi ' + info.versi + ' siap diunduh.');
    const pilih = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['Perbarui Sekarang', 'Nanti'], defaultId: 0, cancelId: 1,
      title: 'Pembaruan Tersedia',
      message: 'Versi terbaru DEUA (' + info.versi + ') sudah tersedia.',
      detail: 'Perbarui sekarang? Unduhannya otomatis diperiksa keutuhannya sebelum dipasang.',
    });
    if (pilih.response === 0) await unduhDanPasang(info);
  } catch (e) {}
}

// ---------- Posisi & ukuran jendela diingat ----------
const berkasState = () => path.join(app.getPath('userData'), 'window-state.json');
function bacaState() {
  const bawaan = { width: 1280, height: 820, maximized: false };
  try {
    const st = JSON.parse(fs.readFileSync(berkasState(), 'utf8'));
    const width = Math.max(380, Number(st.width) || bawaan.width);
    const height = Math.max(560, Number(st.height) || bawaan.height);
    const hasil = { width, height, maximized: !!st.maximized };
    if (Number.isFinite(st.x) && Number.isFinite(st.y)) {
      const terlihat = screen.getAllDisplays().some((d) => {
        const a = d.workArea;
        return st.x < a.x + a.width - 80 && st.x + width > a.x + 80 && st.y >= a.y - 10 && st.y < a.y + a.height - 80;
      });
      if (terlihat) { hasil.x = st.x; hasil.y = st.y; }
    }
    return hasil;
  } catch (e) {
    return bawaan;
  }
}
function simpanState() {
  if (!win || win.isDestroyed()) return;
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(berkasState(), JSON.stringify({ ...b, maximized: win.isMaximized() }));
  } catch (e) {}
}

// ---------- Layar pembuka ----------
let splash = null;
function bukaSplash() {
  splash = new BrowserWindow({
    width: 480,
    height: 320,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    center: true,
    hasShadow: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  splash.once('ready-to-show', () => { if (splash && !splash.isDestroyed()) splash.show(); });
  splash.on('closed', () => { splash = null; });
  splash.loadFile(path.join(__dirname, 'splash.html')).catch(() => {});
}
function tutupSplash() {
  if (splash && !splash.isDestroyed()) splash.close();
}

// ---------- Hilangkan banner "Aplikasi ini dibuat oleh pengguna Google Apps Script" ----------
const SKRIP_BANNER = `(function () {
  if (window.__deuaBanner) { window.__deuaBanner(); return; }
  function teksBanner(t) {
    t = (t || '').toLowerCase();
    return t.indexOf('google apps script') !== -1 && (t.indexOf('laporkan penyalahgunaan') !== -1 || t.indexOf('report abuse') !== -1 || t.indexOf('pelajari lebih lanjut') !== -1 || t.indexOf('learn more') !== -1);
  }
  function cari() {
    var known = document.querySelector('#warning, #warning-bar, #warning-bar-table, .warning-bar, [data-warning-bar]');
    if (known && !known.querySelector('iframe')) return known;
    var c = document.querySelectorAll('body > div, body > header, body > section, body > table, div'), best = null;
    for (var i = 0; i < c.length; i++) {
      var el = c[i];
      if (!el || el.querySelector('iframe')) continue;
      var r = el.getBoundingClientRect();
      if (r.height <= 0 || r.height > 140 || r.top > 80) continue;
      if (teksBanner(el.innerText || el.textContent)) best = el;
    }
    return best;
  }
  function pinFrame() {
    var f = document.getElementById('sandboxFrame');
    if (!f) return;
    f.style.setProperty('top', '${TINGGI_BAR}px', 'important');
    f.style.setProperty('height', 'calc(100% - ${TINGGI_BAR}px)', 'important');
    var p = f.parentElement;
    if (p && p !== document.body && p !== document.documentElement) {
      p.style.setProperty('top', '${TINGGI_BAR}px', 'important');
      ['padding-top', 'margin-top'].forEach(function (k) { p.style.setProperty(k, '0px', 'important'); });
      p.style.setProperty('height', 'calc(100% - ${TINGGI_BAR}px)', 'important');
    }
  }
  function hilang() {
    pinFrame();
    var b = cari();
    if (!b) return false;
    if (b.dataset && b.dataset.deuaDismissed === '1') return true;
    if (b.dataset) b.dataset.deuaDismissed = '1';
    var x = b.querySelector('#warning-bar-dismiss, #warning-bar-close, #dismiss-button, [aria-label*="tutup" i], [aria-label*="close" i], [aria-label*="dismiss" i], [title*="tutup" i], [title*="close" i]');
    if (x) { try { x.click(); } catch (e) {} }
    b.style.setProperty('display', 'none', 'important');
    b.style.setProperty('height', '0px', 'important');
    pinFrame();
    return true;
  }
  window.__deuaBanner = hilang;
  hilang();
  if (document.body && typeof MutationObserver !== 'undefined') {
    var mo = new MutationObserver(hilang);
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 20000);
  }
})();`;
function sembunyikanBanner(wc) {
  try {
    if (!wc || wc.isDestroyed()) return;
    if (!/^https:\/\/script\.google\.com\//.test(wc.getURL())) return;
    wc.executeJavaScript(SKRIP_BANNER, false).catch(() => {});
  } catch (e) {}
}

// ---------- Jendela ----------
function buatJendela() {
  const st = bacaState();
  const gelap = nativeTheme.shouldUseDarkColors;
  win = new BrowserWindow({
    width: st.width,
    height: st.height,
    x: st.x,
    y: st.y,
    minWidth: 380,
    minHeight: 560,
    show: false,
    title: 'DEUA',
    backgroundColor: gelap ? '#0f172a' : '#f8fafc',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: gelap ? '#0f172a' : '#f8fafc', symbolColor: gelap ? '#e2e8f0' : '#0f172a', height: TINGGI_BAR },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  if (st.maximized) win.maximize();
  win.on('close', (e) => {
    if (media.adaSesi()) {
      const pilih = dialog.showMessageBoxSync(win, {
        type: 'warning', buttons: ['Tetap di Sini', 'Tutup DEUA'], defaultId: 0, cancelId: 0,
        title: 'Rapat masih berjalan', message: 'Menutup DEUA akan mengeluarkan Anda dari rapat/presentasi.',
        detail: 'Minimalkan jendela saja bila ingin pindah aplikasi.',
      });
      if (pilih === 0) { e.preventDefault(); return; }
    }
    simpanState();
  });
  win.on('closed', () => { media.hapusSesi(null); win = null; tutupSplash(); });

  const wc = win.webContents;

  // Tampilkan jendela utama setelah isi web (frame Apps Script) siap, lalu tutup layar pembuka.
  let tampil = false;
  const munculkan = () => {
    if (tampil || !win || win.isDestroyed()) return;
    tampil = true;
    win.show();
    tutupSplash();
  };
  wc.on('did-frame-finish-load', (e, isMainFrame) => {
    if (!isMainFrame) setTimeout(munculkan, 600);
  });
  wc.on('did-finish-load', () => {
    const url = wc.getURL();
    if (url.startsWith('file://')) munculkan();   // halaman error
    else setTimeout(munculkan, 7000);             // jaga-jaga bila frame tidak melapor
    sembunyikanBanner(wc);
    pasangBar(wc);
  });
  wc.on('dom-ready', () => { sembunyikanBanner(wc); pasangBar(wc); });
  setTimeout(munculkan, 20000);

  // Halaman web milik sendiri tampil di aplikasi; Drive, YouTube, Spotify, dll. ke browser.
  media.pasangRute(wc);
  wc.on('will-navigate', (e, url) => {
    if (url.startsWith('file://')) return;
    const t = media.tujuan(url);
    if (t === 'app') return;
    e.preventDefault();
    if (t === 'popup') {
      const anak = new BrowserWindow({ width: 1000, height: 720, autoHideMenuBar: true, title: 'DEUA', webPreferences: { sandbox: true, contextIsolation: true } });
      media.pasangRute(anak.webContents);
      anak.loadURL(url).catch(() => {});
    } else {
      bukaLuar(url);
    }
  });

  wc.on('did-fail-load', (e, code, desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && !url.startsWith('file://')) tampilkanError();   // -3 = dibatalkan
  });
  wc.on('did-navigate', (e, url, httpCode) => {
    media.hapusSesi(win);   // halaman dimuat ulang: sesi lama sudah tidak ada
    if (httpCode >= 500) tampilkanError();
  });

  // Proses render mati: muat ulang otomatis (maksimal 3 kali per menit).
  wc.on('render-process-gone', () => {
    media.hapusSesi(win);
    const now = Date.now();
    crashTimes = crashTimes.filter((t) => now - t < 60000).concat(now);
    if (crashTimes.length > 3) { tampilkanError(); return; }
    setTimeout(() => { if (win && !win.isDestroyed()) win.loadURL(TARGET_URL).catch(() => {}); }, 500);
  });

  // Pintasan: F5/Ctrl+R muat ulang, F11 layar penuh, Ctrl +/-/0 zoom.
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const k = input.key;
    if (k === 'F5' || (input.control && k.toLowerCase() === 'r')) {
      e.preventDefault();
      const cur = wc.getURL();
      if (!cur || cur.startsWith('file://')) win.loadURL(TARGET_URL).catch(() => {});
      else wc.reload();
    } else if (k === 'F11') {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    } else if (input.control && (k === '+' || k === '=')) {
      e.preventDefault(); wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 3));
    } else if (input.control && k === '-') {
      e.preventDefault(); wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3));
    } else if (input.control && k === '0') {
      e.preventDefault(); wc.setZoomLevel(0);
    }
  });

  win.loadURL(TARGET_URL).catch(() => {});
}

app.setAppUserModelId('com.deua.windows');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);

    // UA seperti Chrome biasa + penanda DEUA-Windows/<versi> supaya web mengenali aplikasinya.
    const ua = session.defaultSession.getUserAgent()
      .replace(/\sElectron\/\S+/, '')
      .replace(/\sdeua[\w-]*\/\S+/i, '');
    session.defaultSession.setUserAgent(ua + ' DEUA-Windows/' + app.getVersion());

    // Izin: papan klip & layar penuh; kamera/mikrofon/layar/notifikasi hanya untuk halaman DEUA.
    media.pasangIzin(() => (win && !win.isDestroyed() ? win : null));

    bukaSplash();
    buatJendela();
    setTimeout(cekPembaruan, 6000);
    setInterval(cekPembaruan, 6 * 60 * 60 * 1000);
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) buatJendela(); });
  });

  app.on('window-all-closed', () => app.quit());
}
