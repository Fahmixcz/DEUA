'use strict';
// Izin kamera/mikrofon/bagikan layar, mode rapat di latar belakang, dan aturan tautan.
const { BrowserWindow, desktopCapturer, ipcMain, powerSaveBlocker, session, shell } = require('electron');
const path = require('path');

const APP_HOSTS = ['script.google.com', 'accounts.google.com'];
const POPUP_HOSTS = ['deua-music.servercupwaiserv.workers.dev']; // situs sendiri: jendela dalam aplikasi, tanpa jembatan

function bacaUrl(url) {
  try { return new URL(url); } catch (e) { return null; }
}

/** Tautan di halaman Google sering dibungkus https://www.google.com/url?q=... */
function bukaBungkus(url) {
  const u = bacaUrl(url);
  if (u && u.hostname === 'www.google.com' && u.pathname === '/url') {
    const q = u.searchParams.get('q') || u.searchParams.get('url');
    if (q && /^https?:\/\//i.test(q)) return q;
  }
  return url;
}

/** 'app' | 'popup' | 'luar' */
function tujuan(url) {
  const u = bacaUrl(bukaBungkus(url));
  if (!u || u.protocol !== 'https:') return 'luar';
  if (APP_HOSTS.includes(u.hostname) || u.hostname.endsWith('.googleusercontent.com')) return 'app';
  return POPUP_HOSTS.includes(u.hostname) ? 'popup' : 'luar';
}

function asalMedia(url) {
  const u = bacaUrl(url);
  return !!u && u.protocol === 'https:' && (u.hostname === 'script.google.com' || u.hostname.endsWith('.googleusercontent.com'));
}

function bukaLuar(url) {
  const u = bacaUrl(bukaBungkus(url));
  if (u && ['https:', 'http:', 'mailto:', 'tel:'].includes(u.protocol)) shell.openExternal(u.toString()).catch(() => {});
}

// ---------- Aturan tautan ----------
function pasangRute(wc) {
  wc.setWindowOpenHandler(({ url }) => {
    // about:blank: web membuka tab kosong dulu, alamatnya diisi belakangan.
    if (url === 'about:blank' || tujuan(url) !== 'luar') {
      return { action: 'allow', overrideBrowserWindowOptions: { width: 1000, height: 720, autoHideMenuBar: true, title: 'DEUA' } };
    }
    bukaLuar(url);
    return { action: 'deny' };
  });
  wc.on('did-create-window', (anak) => {
    const isi = anak.webContents;
    pasangRute(isi);
    const saring = (e, url) => {
      if (url === 'about:blank' || tujuan(url) !== 'luar') return;
      e.preventDefault();
      bukaLuar(url);
      const sekarang = isi.getURL();
      if (!sekarang || sekarang === 'about:blank') setImmediate(() => { if (!anak.isDestroyed()) anak.close(); });
    };
    isi.on('will-navigate', saring);
    isi.on('will-redirect', (e, url, inPlace, isMainFrame) => { if (isMainFrame) saring(e, url); });
  });
}

// ---------- Bagikan layar ----------
let pemilih = null; // { jendela, sumber, selesai }

ipcMain.handle('deua:picker-list', (event) => {
  if (!pemilih || event.sender !== pemilih.jendela.webContents) return [];
  return pemilih.sumber.map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL() }));
});
ipcMain.on('deua:picker-pick', (event, id) => {
  if (!pemilih || event.sender !== pemilih.jendela.webContents) return;
  pemilih.selesai(pemilih.sumber.find((s) => s.id === id) || null);
});

async function pilihSumber(induk) {
  const sumber = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
  if (pemilih) pemilih.selesai(null);
  return new Promise((resolve) => {
    const jendela = new BrowserWindow({
      parent: induk, modal: true, width: 760, height: 560, autoHideMenuBar: true, title: 'Bagikan layar',
      webPreferences: { preload: path.join(__dirname, 'picker-preload.js'), contextIsolation: true, sandbox: true },
    });
    let beres = false;
    const selesai = (pilihan) => {
      if (beres) return;
      beres = true;
      pemilih = null;
      resolve(pilihan);
      if (!jendela.isDestroyed()) jendela.close();
    };
    pemilih = { jendela, sumber, selesai };
    jendela.on('closed', () => selesai(null));
    jendela.loadFile(path.join(__dirname, 'picker.html')).catch(() => selesai(null));
  });
}

function pasangIzin(ambilJendela) {
  const ses = session.defaultSession;
  const SELALU = ['clipboard-sanitized-write', 'fullscreen'];
  const KHUSUS_WEB = ['media', 'notifications', 'display-capture'];
  ses.setPermissionRequestHandler((wc, permission, cb, details) => {
    const asal = (details && (details.securityOrigin || details.requestingUrl)) || '';
    const utama = ambilJendela() && wc === ambilJendela().webContents;
    cb(SELALU.includes(permission) || (!!utama && KHUSUS_WEB.includes(permission) && asalMedia(asal)));
  });
  ses.setPermissionCheckHandler((wc, permission, origin) =>
    SELALU.includes(permission) || (KHUSUS_WEB.includes(permission) && asalMedia(origin)));
  ses.setDisplayMediaRequestHandler((request, callback) => {
    const tolak = () => { try { callback(null); } catch (e) { try { callback({}); } catch (e2) {} } };
    const induk = ambilJendela();
    if (!induk || !asalMedia(request.securityOrigin)) { tolak(); return; }
    pilihSumber(induk).then((s) => (s ? callback({ video: s }) : tolak())).catch(tolak);
  });
}

// ---------- Mode rapat / presentasi ----------
const sesi = new Map();
let penahan = null;

function terapkan(jendela) {
  const aktif = sesi.size > 0;
  if (jendela && !jendela.isDestroyed()) jendela.webContents.setBackgroundThrottling(!aktif);
  if (penahan !== null) { powerSaveBlocker.stop(penahan); penahan = null; }
  // Presentasi menahan layar tetap menyala; rapat cukup menahan komputer agar tidak tidur.
  if (aktif) penahan = powerSaveBlocker.start(sesi.has('presentasi') ? 'prevent-display-sleep' : 'prevent-app-suspension');
}

function aturSesi(jendela, aktif, jenis, judul) {
  const k = String(jenis || '').slice(0, 20);
  if (aktif) sesi.set(k, String(judul || '').slice(0, 80));
  else sesi.delete(k);
  terapkan(jendela);
}

function hapusSesi(jendela) {
  if (!sesi.size) return;
  sesi.clear();
  terapkan(jendela);
}

const adaSesi = () => sesi.size > 0;

module.exports = { asalMedia, bukaLuar, tujuan, pasangRute, pasangIzin, aturSesi, hapusSesi, adaSesi };
