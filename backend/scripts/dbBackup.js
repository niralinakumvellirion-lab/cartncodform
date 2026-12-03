/**
 * Nightly database backup (run by .github/workflows/db-backup.yml).
 *
 *   MONGODB_URI=... BACKUP_KEY=... node scripts/dbBackup.js --out ../backup-out
 *
 * Reads every collection, writes JSON lines, gzips, encrypts with BACKUP_KEY
 * (AES-256-GCM) and saves <out>/ccf-backup-<YYYY-MM-DD>.ccfbk.
 * Read-only on the database. Logs collection names and counts only — no PII.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const dns = require('dns');
const { MongoClient } = require('mongoose').mongo;
const { encrypt, MIN_KEY_LEN } = require('../utils/backupCrypto');
const { headerLine, collectionLine, docLine, isBackedUp, backupFileName } = require('../utils/backupArchive');

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function ensureSrv(uri) {
  if (!uri.startsWith('mongodb+srv://')) return;
  const host = (uri.split('@')[1] || '').split(/[/?]/)[0];
  try { await dns.promises.resolveSrv(`_mongodb._tcp.${host}`); } catch { dns.setServers(['8.8.8.8', '1.1.1.1']); }
}

async function main() {
  const uri = process.env.MONGODB_URI;
  const key = process.env.BACKUP_KEY;
  if (!uri) throw new Error('MONGODB_URI is not set');
  if (!key || key.length < MIN_KEY_LEN) throw new Error(`BACKUP_KEY is missing or shorter than ${MIN_KEY_LEN} characters`);

  const outDir = path.resolve(argValue('--out', 'backup-out'));
  fs.mkdirSync(outDir, { recursive: true });

  await ensureSrv(uri);
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 20000, readPreference: 'secondaryPreferred' });
  await client.connect();
  try {
    const db = client.db();
    const gzip = zlib.createGzip({ level: 9 });
    const chunks = [];
    gzip.on('data', (c) => chunks.push(c));
    const done = new Promise((resolve, reject) => { gzip.on('end', resolve); gzip.on('error', reject); });
    const write = (line) => new Promise((resolve) => { if (gzip.write(`${line}\n`)) resolve(); else gzip.once('drain', resolve); });

    await write(headerLine(db.databaseName));
    const cols = (await db.listCollections({}, { nameOnly: false }).toArray())
      .filter((c) => c.type !== 'view' && isBackedUp(c.name))
      .map((c) => c.name)
      .sort();

    let total = 0;
    for (const name of cols) {
      const col = db.collection(name);
      await write(collectionLine(name, await col.indexes()));
      let n = 0;
      for await (const doc of col.find({}, { batchSize: 500 })) {
        await write(docLine(name, doc));
        n += 1;
      }
      total += n;
      console.log(`backup: ${name} ${n}`);
    }
    gzip.end();
    await done;

    const file = path.join(outDir, backupFileName());
    fs.writeFileSync(file, encrypt(Buffer.concat(chunks), key));
    const mb = (fs.statSync(file).size / 1048576).toFixed(1);
    console.log(`backup: done — ${cols.length} collections, ${total} documents, ${mb} MB encrypted`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(`backup failed: ${err.message}`);
  process.exit(1);
});
