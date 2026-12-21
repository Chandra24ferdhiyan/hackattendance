const crypto = require('crypto');

const SALT_HEADER = Buffer.from('Salted__', 'ascii');

function getDefaultKey() {
  if (process.env.PRESENSI_AES_KEY) {
    return process.env.PRESENSI_AES_KEY;
  }
  const codes = [117, 116, 121, 106, 111, 109, 98, 111, 114, 49, 50, 51];
  return String.fromCharCode(...codes);
}

/**
 * OpenSSL / CryptoJS compatible EVP_BytesToKey using MD5.
 */
function evpBytesToKey(passwordBuf, saltBuf, keyLen = 32, ivLen = 16) {
  let derived = Buffer.alloc(0);
  let previous = Buffer.alloc(0);

  while (derived.length < keyLen + ivLen) {
    const hash = crypto.createHash('md5');
    hash.update(previous);
    hash.update(passwordBuf);
    hash.update(saltBuf);
    previous = hash.digest();
    derived = Buffer.concat([derived, previous]);
  }

  return {
    key: derived.subarray(0, keyLen),
    iv: derived.subarray(keyLen, keyLen + ivLen),
  };
}

/**
 * Encrypt plaintext to Base64 AES-256-CBC payload with "Salted__" header.
 */
function encryptSalted(plaintext, password = getDefaultKey()) {
  const salt = crypto.randomBytes(8);
  const { key, iv } = evpBytesToKey(Buffer.from(password, 'utf8'), salt);

  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  cipher.setAutoPadding(true); // PKCS7
  const encrypted = Buffer.concat([
    cipher.update(Buffer.from(String(plaintext), 'utf8')),
    cipher.final(),
  ]);

  return Buffer.concat([SALT_HEADER, salt, encrypted]).toString('base64');
}

/**
 * Decrypt Base64 AES-256-CBC payload with "Salted__" header.
 */
function decryptSalted(ciphertext, password = getDefaultKey(), options = {}) {
  let cleaned = String(ciphertext || '').trim();
  if (options.isUrlEncoded) {
    // decodeURIComponent preserves literal '+' when not percent-encoded
    cleaned = decodeURIComponent(cleaned);
  }
  cleaned = cleaned.replace(/[\r\n]/g, '');
  if (!cleaned) {
    throw new Error('Ciphertext tidak boleh kosong');
  }
  const padLen = (4 - (cleaned.length % 4)) % 4;
  if (padLen === 3) {
    throw new Error('Panjang string Base64 tidak valid');
  }
  const padded = cleaned + '='.repeat(padLen);
  const raw = Buffer.from(padded, 'base64');

  if (raw.length < 32 || !raw.subarray(0, 8).equals(SALT_HEADER)) {
    throw new Error('Format ciphertext tidak valid (header bukan Salted__)');
  }

  const salt = raw.subarray(8, 16);
  const encrypted = raw.subarray(16);
  if (encrypted.length === 0 || encrypted.length % 16 !== 0) {
    throw new Error('Panjang ciphertext tidak valid (bukan kelipatan 16 byte)');
  }

  const { key, iv } = evpBytesToKey(Buffer.from(password, 'utf8'), salt);
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  decipher.setAutoPadding(true); // PKCS7

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Validasi format CSV jadwal: id_jadwal,pertemuan,YYYY-MM-DD,HH:MM,HH:MM
 */
function validateScheduleCsv(plaintext) {
  const parts = String(plaintext || '')
    .trim()
    .split(',')
    .map((p) => p.trim());

  if (parts.length !== 5) {
    throw new Error('Format payload jadwal harus 5 kolom CSV: id_jadwal,pertemuan,YYYY-MM-DD,HH:MM,HH:MM');
  }

  const [idJadwal, pertemuan, tanggal, jamMulai, jamSelesai] = parts;
  if (!/^\d+$/.test(idJadwal)) {
    throw new Error(`id_jadwal harus berupa angka: ${idJadwal}`);
  }
  if (!/^\d+$/.test(pertemuan) || Number(pertemuan) <= 0) {
    throw new Error(`pertemuan harus bilangan bulat positif: ${pertemuan}`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    throw new Error(`Format tanggal harus YYYY-MM-DD: ${tanggal}`);
  }
  if (!/^\d{2}:\d{2}$/.test(jamMulai) || !/^\d{2}:\d{2}$/.test(jamSelesai)) {
    throw new Error(`Format jam harus HH:MM: ${jamMulai} - ${jamSelesai}`);
  }
  if (jamMulai >= jamSelesai) {
    throw new Error(`jam_mulai (${jamMulai}) harus lebih awal dari jam_selesai (${jamSelesai})`);
  }

  return {
    idJadwal,
    pertemuan: Number(pertemuan),
    tanggal,
    jamMulai,
    jamSelesai,
  };
}

/**
 * Bangun payload terenkripsi format CSV jadwal.
 */
function buildScheduleCsvPayload(idJadwal, pertemuan, tanggal, jamMulai, jamSelesai, password = getDefaultKey()) {
  const csv = `${idJadwal},${pertemuan},${tanggal},${jamMulai},${jamSelesai}`;
  validateScheduleCsv(csv);
  return encryptSalted(csv, password);
}

function buildEncryptedCheckinPayload(session) {
  return encryptSalted(
    JSON.stringify({
      session: session.id,
      code: session.code,
    })
  );
}

function parseEncryptedCheckinPayload(token) {
  const plain = decryptSalted(token);
  const parsed = JSON.parse(plain);
  if (!parsed || !parsed.session || !parsed.code) {
    throw new Error('Isi payload QR tidak lengkap');
  }
  return {
    sessionId: String(parsed.session),
    code: String(parsed.code).trim().toUpperCase(),
  };
}

module.exports = {
  encryptSalted,
  decryptSalted,
  validateScheduleCsv,
  buildScheduleCsvPayload,
  buildEncryptedCheckinPayload,
  parseEncryptedCheckinPayload,
};
