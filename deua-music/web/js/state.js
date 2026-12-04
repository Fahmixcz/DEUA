// Keadaan bersama antar modul tampilan.
export const S = {
  suka: {},           // kunci lagu → 1 (lagu yang disukai)
  playlist: null,     // cache daftar playlist (null = belum dimuat)
  view: 'cari',       // cari | perpus | playlist | impor | unggah | lihat
  tab: 'playlist',    // tab di Perpustakaan: playlist | suka | riwayat | unggah | offline
  lid: null,          // id playlist yang dibagikan (halaman pratinjau)
  luring: false,      // true = masuk tanpa sesi, hanya lagu tersimpan offline
  pid: null,          // id playlist yang sedang dibuka
  render: function () {},        // diisi app.js: gambar ulang isi halaman aktif
  segarPemutar: function () {}   // diisi app.js: gambar ulang mini/pemutar penuh
};
