/**
 * Restore a backup made by scripts/dbBackup.js.
 *
 *   BACKUP_KEY=... RESTORE_MONGODB_URI=... node scripts/dbRestore.js <file.ccfbk> --yes [--drop] [--only Col1,Col2]
 *   BACKUP_KEY=... node scripts/dbRestore.js <file.ccfbk> --list
 *
 * Uses RESTORE_MONGODB_URI (not MONGODB_URI) so it is never pointed at the live
 * database by accident. Without --drop it refuses collections that already
 * have documents. Logs names and counts only.
 */

const fs = require('fs');
const zlib = require('zlib');
const dns = require('dns');
const { MongoClient } = require('mongoose').mongo;
const { decrypt } = require('../utils/backupCrypto');
const { parseArchive } = require('../utils/backupArchive');

const has = (flag) => process.argv.includes(flag);
function argValue(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function ensureSrv(uri) {
  if (!uri.startsWith('mongodb+srv://')) return;
  const host = (uri.split('@')[1] || '').split(/[/?]/)[0];
  try { await dns.promises.resolveSrv(`_mongodb._tcp.${host}`); } catch { dns.setServers(['8.8.8.8', '1.1.1.1']); }
}

async function main() {
  const file = process.argv[2];
  if (!file || file.startsWith('--')) throw new Error('Give the backup file path first');
  const plain = zlib.gunzipSync(decrypt(fs.readFileSync(file), process.env.BACKUP_KEY));
  const { header, collections } = parseArchive(plain.toString('utf8'));
  console.log(`restore: backup of "${header.db}" made ${header.createdAt}`);

  const only = argValue('--only') ? new Set(argValue('--only').split(',')) : null;
  const names = [...collections.keys()].filter((n) => !only || only.has(n));

  if (has('--list')) {
    names.forEach((n) => console.log(`  ${n} ${collections.get(n).docs.length}`));
    return;
  }

  const uri = process.env.RESTORE_MONGODB_URI;
  if (!uri) throw new Error('RESTORE_MONGODB_URI is not set');
  if (!has('--yes')) throw new Error('Add --yes to write to the database');

  await ensureSrv(uri);
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 20000 });
  await client.connect();
  try {
    const db = client.db();
    for (const name of names) {
      const { indexes, docs } = collections.get(name);
      const col = db.collection(name);
      const existing = await col.estimatedDocumentCount();
      if (existing > 0) {
        if (!has('--drop')) throw new Error(`${name} already has ${existing} documents — add --drop to replace`);
        await col.deleteMany({});
      }
      for (let i = 0; i < docs.length; i += 500) {
        await col.insertMany(docs.slice(i, i + 500), { ordered: false });
      }
      for (const ix of indexes) {
        const { key, ...options } = ix;
        try { await col.createIndex(key, options); } catch (e) { console.warn(`restore: index ${ix.name} on ${name} skipped (${e.codeName || e.message})`); }
      }
      console.log(`restore: ${name} ${docs.length}`);
    }
    console.log('restore: done');
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(`restore failed: ${err.message}`);
  process.exit(1);
});
