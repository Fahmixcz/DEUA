-- DEUA: Musik & Chat. Jalankan sekali di phpMyAdmin (pilih database dulu, tab "SQL").
-- MySQL 5.7+/MariaDB 10.3+, utf8mb4.
SET NAMES utf8mb4;

-- Sesi yang sudah diverifikasi ke Apps Script (hanya sidik SHA-256 token, bukan token aslinya)
CREATE TABLE IF NOT EXISTS sesi_cache (
  token_hash CHAR(64) NOT NULL PRIMARY KEY,
  absen      TINYINT UNSIGNED NOT NULL,
  nama       VARCHAR(80) NOT NULL,
  kelola     TINYINT(1) NOT NULL DEFAULT 0,
  kadaluarsa INT UNSIGNED NOT NULL,
  KEY k_kadaluarsa (kadaluarsa)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Daftar nama siswa (untuk chat pribadi), disalin dari Apps Script
CREATE TABLE IF NOT EXISTS siswa_cache (
  absen      TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  nama       VARCHAR(80) NOT NULL,
  diperbarui INT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Pembatas laju serbaguna (per siswa per menit, kuota harian, dll.)
CREATE TABLE IF NOT EXISTS batas (
  kunci   VARCHAR(80) NOT NULL,
  jendela INT UNSIGNED NOT NULL,
  n       INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (kunci, jendela)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ================= MUSIK =================
CREATE TABLE IF NOT EXISTS musik_cache (
  kueri_hash CHAR(40) NOT NULL PRIMARY KEY,
  kueri      VARCHAR(120) NOT NULL,
  hasil      MEDIUMTEXT NOT NULL,
  dibuat     INT UNSIGNED NOT NULL,
  KEY k_dibuat (dibuat)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS musik_lagu (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  sumber    ENUM('youtube','soundcloud','spotify','deezer') NOT NULL,
  kode      VARCHAR(255) NOT NULL,          -- youtube: 11 karakter | soundcloud: URL | spotify: track/ID
  judul     VARCHAR(160) NOT NULL,
  artis     VARCHAR(120) NOT NULL DEFAULT '',
  sampul    VARCHAR(300) NOT NULL DEFAULT '',
  detik     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  oleh      TINYINT UNSIGNED NOT NULL,
  dibuat    INT UNSIGNED NOT NULL,
  UNIQUE KEY u_sumber_kode (sumber, kode(190)),
  KEY k_dibuat (dibuat)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS musik_suara (
  lagu_id INT UNSIGNED NOT NULL,
  absen   TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (lagu_id, absen),
  CONSTRAINT fk_suara_lagu FOREIGN KEY (lagu_id) REFERENCES musik_lagu(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ================= CHAT =================
CREATE TABLE IF NOT EXISTS chat_kamar (
  id    INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  kunci VARCHAR(20) NOT NULL UNIQUE,        -- 'kelas' atau 'p_<kecil>_<besar>' untuk chat pribadi
  jenis ENUM('kelas','pribadi') NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO chat_kamar (kunci, jenis) VALUES ('kelas', 'kelas');

CREATE TABLE IF NOT EXISTS chat_pesan (
  id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  kamar_id  INT UNSIGNED NOT NULL,
  pengirim  TINYINT UNSIGNED NOT NULL,
  isi       VARCHAR(1000) NOT NULL,
  balas_ke  BIGINT UNSIGNED NULL,
  dibuat    INT UNSIGNED NOT NULL,
  dihapus   TINYINT(1) NOT NULL DEFAULT 0,
  KEY k_kamar_id (kamar_id, id),
  KEY k_dibuat (dibuat)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS chat_baca (
  kamar_id   INT UNSIGNED NOT NULL,
  absen      TINYINT UNSIGNED NOT NULL,
  terakhir   BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (kamar_id, absen)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS chat_status (
  absen          TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  terlihat       INT UNSIGNED NOT NULL DEFAULT 0,   -- terakhir polling (unix)
  ketik_kamar    INT UNSIGNED NOT NULL DEFAULT 0,
  ketik_hingga   INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
