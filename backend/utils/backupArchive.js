/**
 * Backup archive format (before gzip + encryption): JSON lines.
 *
 *   {"v":1,"createdAt":"...","db":"<name>"}                 first line
 *   {"collection":"<name>","indexes":[...]}                  one per collection
 *   {"c":"<name>","d":<canonical EJSON document>}            one per document
 *
 * Canonical EJSON keeps BSON types exact (ObjectId, Date, Binary, Long, Decimal).
 */

const { EJSON } = require('mongoose').mongo.BSON;

const VERSION = 1;

function headerLine(dbName, createdAt = new Date()) {
  return JSON.stringify({ v: VERSION, createdAt: createdAt.toISOString(), db: dbName });
}

function collectionLine(name, indexes) {
  // _id_ always exists; key/options of the rest are recreated on restore.
  const keep = (indexes || []).filter((ix) => ix.name !== '_id_').map((ix) => {
    const { v, ns, ...rest } = ix;
    return rest;
  });
  return JSON.stringify({ collection: name, indexes: keep });
}

function docLine(collection, doc) {
  return `{"c":${JSON.stringify(collection)},"d":${EJSON.stringify(doc, { relaxed: false })}}`;
}

/** Parse archive text into { header, collections: Map<name, {indexes, docs[]}> }. */
function parseArchive(text) {
  const lines = text.split('\n').filter((l) => l.trim());
  if (!lines.length) throw new Error('Empty backup');
  const header = JSON.parse(lines[0]);
  if (header.v !== VERSION) throw new Error(`Unsupported backup version ${header.v}`);
  const collections = new Map();
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith('{"collection":')) {
      const { collection, indexes } = JSON.parse(line);
      collections.set(collection, { indexes: indexes || [], docs: [] });
    } else {
      const { c, d } = EJSON.parse(line, { relaxed: false });
      if (!collections.has(c)) collections.set(c, { indexes: [], docs: [] });
      collections.get(c).docs.push(d);
    }
  }
  return { header, collections };
}

function isBackedUp(name) {
  return !name.startsWith('system.');
}

function backupFileName(date = new Date()) {
  return `ccf-backup-${date.toISOString().slice(0, 10)}.ccfbk`;
}

module.exports = { headerLine, collectionLine, docLine, parseArchive, isBackedUp, backupFileName, VERSION };
