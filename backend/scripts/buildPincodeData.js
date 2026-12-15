#!/usr/bin/env node
'use strict';

/**
 * Builds backend/data/pincodes.json (pincode -> district and state) from India Post's
 * "All India Pincode Directory till last month" CSV on data.gov.in (updated monthly,
 * Government Open Data License - India). The COD form uses it to check that a pincode
 * exists and to fill in the city (utils/pincodes.js).
 *
 * Refresh: download the CSV from
 *   https://data.gov.in/resource/all-india-pincode-directory-till-last-month
 * then run
 *   node scripts/buildPincodeData.js /path/to/pincode.csv 2026-08-10
 * (the second argument is the "last updated" date shown on that page).
 *
 * Columns used: pincode, district, statename, delivery. A pincode listed under more than
 * one district gets the district most of its post offices are in (delivery offices first).
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '../data/pincodes.json');

// India Post spells a few big-city districts differently from what shoppers type.
const CITY_NAMES = {
  AHMADABAD: 'Ahmedabad',
  'BENGALURU URBAN': 'Bengaluru',
};
const SMALL_WORDS = new Set(['and', 'of', 'the']);

function titleCase(raw) {
  const s = String(raw || '').trim().replace(/\s+/g, ' ');
  const upper = s.toUpperCase();
  if (CITY_NAMES[upper]) return CITY_NAMES[upper];
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.replace(/(^|[-(])([a-z])/g, (m, a, b) => a + b.toUpperCase())))
    .join(' ');
}

function stateName(raw) {
  return titleCase(String(raw || '').trim().replace(/^THE\s+/i, ''));
}

/** Minimal CSV line parser: commas, double-quoted fields, "" for a quote inside quotes. */
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const isBlank = (v) => !v || /^n\/?a$/i.test(String(v).trim());

/** CSV text -> { count, places: [[city, state]], pins: { '380015': placeIndex } } */
function buildFromCsv(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const head = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const col = (name) => {
    const i = head.indexOf(name);
    if (i === -1) throw new Error(`pincode CSV has no "${name}" column`);
    return i;
  };
  const iPin = col('pincode');
  const iDist = col('district');
  const iState = col('statename');
  const iDel = head.indexOf('delivery');

  // pincode -> Map("DISTRICT|STATE" -> score); delivery offices count more.
  const votes = new Map();
  for (let n = 1; n < lines.length; n++) {
    const f = parseCsvLine(lines[n]);
    const pin = String(f[iPin] || '').trim();
    if (!/^[1-9]\d{5}$/.test(pin)) continue;
    if (!votes.has(pin)) votes.set(pin, new Map());
    const dist = f[iDist];
    const st = f[iState];
    if (isBlank(dist) || isBlank(st)) continue;
    const key = `${String(dist).trim().toUpperCase()}|${String(st).trim().toUpperCase()}`;
    const weight = iDel !== -1 && String(f[iDel]).trim() === 'Delivery' ? 1000 : 1;
    const m = votes.get(pin);
    m.set(key, (m.get(key) || 0) + weight);
  }

  const places = [];
  const placeIndex = new Map();
  const pins = {};
  for (const pin of [...votes.keys()].sort()) {
    const m = votes.get(pin);
    let best = null;
    for (const [key, score] of m) if (!best || score > best[1]) best = [key, score];
    if (!best) { pins[pin] = -1; continue; } // listed, but no district or state given
    if (!placeIndex.has(best[0])) {
      const [d, s] = best[0].split('|');
      placeIndex.set(best[0], places.length);
      places.push([titleCase(d), stateName(s)]);
    }
    pins[pin] = placeIndex.get(best[0]);
  }
  return { count: Object.keys(pins).length, places, pins };
}

if (require.main === module) {
  const [csvPath, updated] = process.argv.slice(2);
  if (!csvPath) {
    console.error('Usage: node scripts/buildPincodeData.js /path/to/pincode.csv [YYYY-MM-DD]');
    process.exit(1);
  }
  const data = buildFromCsv(fs.readFileSync(csvPath, 'utf8'));
  const out = {
    source: 'India Post, All India Pincode Directory (data.gov.in), Government Open Data License - India',
    updated: updated || null,
    ...data,
  };
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}: ${data.count} pincodes, ${data.places.length} districts, ${fs.statSync(OUT).size} bytes`);
}

module.exports = { buildFromCsv, titleCase, stateName, parseCsvLine };
