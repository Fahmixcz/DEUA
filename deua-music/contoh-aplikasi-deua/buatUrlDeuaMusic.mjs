// Contoh sisi aplikasi Deua utama (JavaScript / WebCrypto): membuat URL Deua Music bertoken.
// Token = JWT HS256 berumur 2 menit, hanya berisi user_id dan nama.
const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const bagian = (obj) => b64url(enc.encode(JSON.stringify(obj)));

// idPlaylist (opsional): buka langsung pratinjau playlist yang dibagikan setelah masuk.
export async function buatUrlDeuaMusic(pengguna, rahasia, urlMusik, idPlaylist) {
  const sekarang = Math.floor(Date.now() / 1000);
  const badan = bagian({ alg: 'HS256', typ: 'JWT' }) + '.' + bagian({
    aud: 'deua-music', iat: sekarang, exp: sekarang + 120,
    user_id: String(pengguna.id), nama: pengguna.nama
  });
  const kunci = await crypto.subtle.importKey('raw', enc.encode(rahasia), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', kunci, enc.encode(badan)));
  return urlMusik + '#token=' + encodeURIComponent(badan + '.' + b64url(sig)) + (/^\d{1,12}$/.test(String(idPlaylist || '')) ? '&playlist=' + idPlaylist : '');
}

// Pemakaian di tombol "Deua Music":
//   const url = await buatUrlDeuaMusic({ id: akun.id, nama: akun.nama }, MUSIK_RAHASIA, 'https://musik.contoh.id/');
//   window.open(url, '_blank');
