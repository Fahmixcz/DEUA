// Daftar lagu yang dipakai bersama oleh pencarian, playlist, Disukai, dan Riwayat.
import { esc, waktu, ikon, cov } from './ui.js';
import * as P from './player.js';
import { S } from './state.js';
import { ubahSuka, menuLagu } from './aksi.js';
import { adaOffline } from './offline.js';

export function daftarHtml(lagu) {
  const aktif = (P.keadaan().lagu || {}).kunci;
  return '<div class="daftar">' + lagu.map((t, i) =>
    '<div class="baris' + (t.kunci === aktif ? ' aktif' : '') + '" data-i="' + i + '" data-k="' + esc(t.kunci) + '" role="button" tabindex="0">' + cov(t, 'cov') +
    '<div class="info"><div class="j">' + esc(t.judul) + '</div><div class="a">' + esc(t.artis) + '</div></div>' +
    (adaOffline(t.kunci) ? '<span class="tanda-off" title="Tersimpan offline" role="img" aria-label="Tersimpan offline">' + ikon('cekbulat') + '</span>' : '') +
    '<span class="meta">' + (t.durasi ? waktu(t.durasi) : '') + '</span>' +
    '<button class="hati' + (S.suka[t.kunci] ? ' on' : '') + '" data-k="' + esc(t.kunci) + '" data-h="' + i + '" aria-label="Suka">' + ikon('hati', !!S.suka[t.kunci]) + '</button>' +
    '<button class="hati lagi" data-m="' + i + '" aria-label="Menu lagu">' + ikon('lagi') + '</button></div>').join('') + '</div>';
}

// konteks: { playlistId } bila daftar ini adalah isi sebuah playlist
export function ikat(el, lagu, konteks) {
  el.querySelectorAll('.baris[data-i]').forEach(b => {
    const mainkan = () => P.putar(lagu, +b.dataset.i);
    b.onclick = e => { if (e.target.closest('.hati')) return; mainkan(); };
    b.onkeydown = e => { if (e.key === 'Enter' && e.target === b) mainkan(); };
  });
  el.querySelectorAll('.hati[data-h]').forEach(b => b.onclick = e => { e.stopPropagation(); ubahSuka(lagu[+b.dataset.h]); });
  el.querySelectorAll('.hati[data-m]').forEach(b => b.onclick = e => { e.stopPropagation(); menuLagu(lagu[+b.dataset.m], konteks); });
}
