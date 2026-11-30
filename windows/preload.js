'use strict';
// Berjalan di halaman utama (script.google.com). Web DEUA berada di iframe Apps Script, jadi web
// mengirim pesan lewat window.top.postMessage; di sini pesan itu disaring lalu diteruskan ke proses utama.
const { ipcRenderer } = require('electron');

const TRUSTED = ['google.com', 'googleusercontent.com', 'gstatic.com', 'googleapis.com'];
const FUNGSI = new Set(['saveDataUrl', 'copyText', 'share', 'syncTheme', 'temaLengkap', 'notify']);

function asalDipercaya(origin) {
  try {
    const u = new URL(origin);
    return u.protocol === 'https:' && TRUSTED.some((d) => u.hostname === d || u.hostname.endsWith('.' + d));
  } catch (e) {
    return false;
  }
}

window.addEventListener('message', (ev) => {
  const d = ev && ev.data;
  if (!d || d.deuaNative !== true || !FUNGSI.has(d.fn) || !Array.isArray(d.args)) return;
  if (!asalDipercaya(ev.origin)) return;
  ipcRenderer.send('deua:call', d.fn, d.args.slice(0, 4));
});
