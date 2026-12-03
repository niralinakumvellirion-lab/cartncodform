/**
 * Encryption for database backup files.
 *
 * The repo is public, so backup files uploaded as GitHub Actions artifacts must
 * be unreadable without the BACKUP_KEY secret.
 *
 * File layout:  MAGIC (6) | salt (16) | iv (12) | auth tag (16) | ciphertext
 * Cipher: AES-256-GCM. Key: scrypt(passphrase, salt). A wrong key or any
 * changed byte makes decrypt() throw.
 */

const crypto = require('crypto');

const MAGIC = Buffer.from('CCFBK1', 'ascii');
const SALT_LEN = 16;
const IV_LEN = 12;
const TAG_LEN = 16;
const MIN_KEY_LEN = 24;

function checkKey(passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_KEY_LEN) {
    throw new Error(`BACKUP_KEY must be at least ${MIN_KEY_LEN} characters`);
  }
}

function deriveKey(passphrase, salt) {
  return crypto.scryptSync(passphrase, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

function encrypt(plain, passphrase) {
  checkKey(passphrase);
  const salt = crypto.randomBytes(SALT_LEN);
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(passphrase, salt), iv);
  cipher.setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

function decrypt(file, passphrase) {
  checkKey(passphrase);
  const head = MAGIC.length;
  if (!Buffer.isBuffer(file) || file.length < head + SALT_LEN + IV_LEN + TAG_LEN
      || !file.subarray(0, head).equals(MAGIC)) {
    throw new Error('Not a CartnCodForm backup file');
  }
  const salt = file.subarray(head, head + SALT_LEN);
  const iv = file.subarray(head + SALT_LEN, head + SALT_LEN + IV_LEN);
  const tag = file.subarray(head + SALT_LEN + IV_LEN, head + SALT_LEN + IV_LEN + TAG_LEN);
  const body = file.subarray(head + SALT_LEN + IV_LEN + TAG_LEN);
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(passphrase, salt), iv);
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch (e) {
    throw new Error('Wrong BACKUP_KEY or the file was changed');
  }
}

module.exports = { encrypt, decrypt, MIN_KEY_LEN };
