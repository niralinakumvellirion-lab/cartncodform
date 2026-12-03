const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { ObjectId, Binary, Decimal128, Long } = require('mongoose').mongo;
const { encrypt, decrypt, MIN_KEY_LEN } = require('../utils/backupCrypto');
const {
  headerLine, collectionLine, docLine, parseArchive, isBackedUp, backupFileName,
} = require('../utils/backupArchive');

const KEY = 'k'.repeat(MIN_KEY_LEN) + '-test-passphrase';

describe('backupCrypto', () => {
  test('round trip', () => {
    const plain = Buffer.from('hello shopper data');
    const file = encrypt(plain, KEY);
    expect(file.includes(plain)).toBe(false);
    expect(decrypt(file, KEY).toString()).toBe('hello shopper data');
  });

  test('same input encrypts differently each time (random salt + iv)', () => {
    const a = encrypt(Buffer.from('x'), KEY);
    const b = encrypt(Buffer.from('x'), KEY);
    expect(a.equals(b)).toBe(false);
  });

  test('wrong key fails', () => {
    const file = encrypt(Buffer.from('secret'), KEY);
    expect(() => decrypt(file, `${KEY}-other`)).toThrow(/Wrong BACKUP_KEY/);
  });

  test('a changed byte fails', () => {
    const file = encrypt(Buffer.from('secret data here'), KEY);
    file[file.length - 1] ^= 1;
    expect(() => decrypt(file, KEY)).toThrow(/Wrong BACKUP_KEY or the file was changed/);
  });

  test('short or missing key is refused', () => {
    expect(() => encrypt(Buffer.from('x'), 'short')).toThrow(/at least/);
    expect(() => encrypt(Buffer.from('x'), undefined)).toThrow(/at least/);
  });

  test('other files are refused', () => {
    expect(() => decrypt(Buffer.from('not a backup at all, just text....................'), KEY))
      .toThrow(/Not a CartnCodForm backup/);
  });
});

describe('backupArchive', () => {
  test('keeps BSON types exactly through gzip + encrypt + parse', () => {
    const id = new ObjectId();
    const created = new Date('2026-12-03T01:02:03.456Z');
    const doc = {
      _id: id,
      shopDomain: 'a.myshopify.com',
      createdAt: created,
      data: new Binary(Buffer.from([1, 2, 3, 250])),
      price: Decimal128.fromString('499.50'),
      big: Long.fromString('9007199254740993'),
      nested: { list: [1, 'two', null] },
    };
    const text = [
      headerLine('ccf', new Date('2026-12-03T00:00:00Z')),
      collectionLine('codorders', [
        { v: 2, key: { _id: 1 }, name: '_id_' },
        { v: 2, key: { shopDomain: 1, createdAt: -1 }, name: 'shop_created', ns: 'ccf.codorders' },
      ]),
      docLine('codorders', doc),
      collectionLine('empties', []),
    ].join('\n');

    const file = encrypt(zlib.gzipSync(text), KEY);
    const back = parseArchive(zlib.gunzipSync(decrypt(file, KEY)).toString('utf8'));

    expect(back.header.db).toBe('ccf');
    expect([...back.collections.keys()]).toEqual(['codorders', 'empties']);
    const { indexes, docs } = back.collections.get('codorders');
    expect(indexes).toEqual([{ key: { shopDomain: 1, createdAt: -1 }, name: 'shop_created' }]);
    const d = docs[0];
    expect(d._id).toBeInstanceOf(ObjectId);
    expect(d._id.equals(id)).toBe(true);
    expect(d.createdAt).toBeInstanceOf(Date);
    expect(d.createdAt.getTime()).toBe(created.getTime());
    expect(Buffer.from(d.data.buffer).equals(Buffer.from([1, 2, 3, 250]))).toBe(true);
    expect(d.price.toString()).toBe('499.50');
    expect(d.big.toString()).toBe('9007199254740993');
    // Canonical EJSON keeps the exact number type (Int32 stays Int32 on restore).
    expect(Number(d.nested.list[0])).toBe(1);
    expect(d.nested.list[0]._bsontype).toBe('Int32');
    expect(d.nested.list.slice(1)).toEqual(['two', null]);
    expect(back.collections.get('empties').docs).toEqual([]);
  });

  test('bad version and empty input are refused', () => {
    expect(() => parseArchive('')).toThrow(/Empty/);
    expect(() => parseArchive('{"v":99}')).toThrow(/Unsupported/);
  });

  test('skips system collections; file name uses the UTC date', () => {
    expect(isBackedUp('system.views')).toBe(false);
    expect(isBackedUp('codorders')).toBe(true);
    expect(backupFileName(new Date('2026-12-03T20:30:00Z'))).toBe('ccf-backup-2026-12-03.ccfbk');
  });
});

describe('backup scripts and workflow', () => {
  const root = path.join(__dirname, '..', '..');
  const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

  test('workflow runs nightly, keeps 30 days, read-only token, secrets only', () => {
    const wf = read('.github/workflows/db-backup.yml');
    expect(wf).toMatch(/cron: '30 20 \* \* \*'/);
    expect(wf).toMatch(/workflow_dispatch/);
    expect(wf).toMatch(/retention-days: 30/);
    expect(wf).toMatch(/contents: read/);
    expect(wf).toMatch(/MONGODB_URI: \$\{\{ secrets\.MONGODB_URI \}\}/);
    expect(wf).toMatch(/BACKUP_KEY: \$\{\{ secrets\.BACKUP_KEY \}\}/);
    expect(wf).not.toMatch(/mongodb(\+srv)?:\/\//);
  });

  test('scripts never log documents', () => {
    for (const f of ['backend/scripts/dbBackup.js', 'backend/scripts/dbRestore.js']) {
      const src = read(f);
      const logs = src.match(/console\.(log|warn|error)\([^;]*\);/g) || [];
      logs.forEach((l) => expect(l).not.toMatch(/\bdoc\b|\bdocs\b(?!\.length)|uri|key\b/i));
    }
  });

  test('restore uses its own URI and needs --yes', () => {
    const src = read('backend/scripts/dbRestore.js');
    expect(src).toMatch(/process\.env\.RESTORE_MONGODB_URI/);
    expect(src).not.toMatch(/process\.env\.MONGODB_URI/);
    expect(src).toMatch(/--yes/);
    expect(src).toMatch(/--drop/);
  });

  test('backup files are git-ignored', () => {
    expect(read('.gitignore')).toMatch(/\*\.ccfbk/);
  });
});
