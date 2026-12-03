// Keadaan bersama antar modul tampilan.
export const S = {
  suka: {},           // kunci lagu → 1 (lagu yang disukai)
  playlist: null,     // cache daftar playlist (null = belum dimuat)
  view: 'cari',       // cari | perpus | playlist
  tab: 'playlist',    // tab di Perpustakaan: playlist | suka | riwayat
  pid: null,          // id playlist yang sedang dibuka
  render: function () {},        // diisi app.js: gambar ulang isi halaman aktif
  segarPemutar: function () {}   // diisi app.js: gambar ulang mini/pemutar penuh
};
