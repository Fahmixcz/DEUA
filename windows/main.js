'use strict';
const { app, BrowserWindow, Menu, Notification, clipboard, dialog, ipcMain, session, shell, net } = require('electron');
const path = require('path');
const fs = require('fs');

const TARGET_URL =
  'https://script.google.com/macros/s/AKfycbycqOT1PR3s36QSPw6upN8OSfbQdrsjqlYKj3z89prwyFNvXap3W65BlnxrrLedSBq6/exec';
const REPO = 'Fahmixcz/DEUA';
const TAG_PREFIX = 'win-v';
const TRUSTED = ['google.com', 'googleusercontent.com', 'gstatic.com', 'googleapis.com'];
const MAKS_BERKAS = 60 * 1024 * 1024;

let win = null;
let crashTimes = [];
let lastNotif = { key: '', at: 0 };

function dipercaya(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && TRUSTED.some((d) => u.hostname === d || u.hostname.endsWith('.' + d));
  } catch (e) {
    return false;
  }
}

function bukaLuar(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' || u.protocol === 'http:') shell.openExternal(u.toString());
  } catch (e) {}
}

function tampilkanError() {
  if (!win || win.isDestroyed()) return;
  win.loadFile(path.join(__dirname, 'error.html'), { query: { u: TARGET_URL } }).catch(() => {});
}

// ---------- Fungsi yang dipanggil web (lewat preload) ----------
const HANDLER = {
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
    const warna = /^#[0-9a-f]{6}$/i.test(bg || '') ? bg : isDark ? '#0f172a' : '#f8fafc';
    try { win.setBackgroundColor(warna); } catch (e) {}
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
  if (!frame || !dipercaya(frame.url)) return;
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
async function cekPembaruan() {
  try {
    const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases?per_page=20`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'DEUA-Windows' },
    });
    if (!res.ok) return;   // mis. repo privat: lewati diam-diam
    const daftar = await res.json();
    const rilis = daftar.find((r) => !r.draft && !r.prerelease && String(r.tag_name).startsWith(TAG_PREFIX));
    if (!rilis || !lebihBaru(rilis.tag_name, app.getVersion()) || sudahTanya === rilis.tag_name) return;
    sudahTanya = rilis.tag_name;
    const aset = (rilis.assets || []).find((a) => /^DEUA-Setup-.*\.exe$/i.test(a.name));
    const url = aset ? aset.browser_download_url : rilis.html_url;
    const pilih = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Unduh Pembaruan', 'Nanti'],
      defaultId: 0,
      cancelId: 1,
      title: 'Pembaruan Tersedia',
      message: 'Versi terbaru DEUA (' + String(rilis.tag_name).slice(TAG_PREFIX.length) + ') sudah tersedia.',
      detail: 'Unduh lalu jalankan pemasangnya; versi lama otomatis diganti.',
    });
    if (pilih.response === 0) bukaLuar(url);
  } catch (e) {}
}

// ---------- Jendela ----------
function buatJendela() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 560,
    show: false,
    title: 'DEUA',
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });

  const wc = win.webContents;

  // Tautan baru: selalu buka di browser, tidak di jendela ini.
  wc.setWindowOpenHandler(({ url }) => {
    bukaLuar(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (url.startsWith('file://')) return;
    if (!dipercaya(url)) {
      e.preventDefault();
      bukaLuar(url);
    }
  });

  wc.on('did-fail-load', (e, code, desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && !url.startsWith('file://')) tampilkanError();   // -3 = dibatalkan
  });
  wc.on('did-navigate', (e, url, httpCode) => {
    if (httpCode >= 500) tampilkanError();
  });

  // Proses render mati: muat ulang otomatis (maksimal 3 kali per menit).
  wc.on('render-process-gone', () => {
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

    // Izin: hanya salin ke papan klip dan layar penuh (video).
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
      cb(permission === 'clipboard-sanitized-write' || permission === 'fullscreen');
    });

    buatJendela();
    setTimeout(cekPembaruan, 6000);
    setInterval(cekPembaruan, 6 * 60 * 60 * 1000);
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) buatJendela(); });
  });

  app.on('window-all-closed', () => app.quit());
}
