'use strict';

/**
 * India Post pincode list: the build script (scripts/buildPincodeData.js) on a small CSV, and the
 * shipped data/pincodes.json the COD form checks against (utils/pincodes.js).
 */
const fs = require('fs');
const path = require('path');
const { buildFromCsv, titleCase, stateName, parseCsvLine } = require('../scripts/buildPincodeData');
const { lookupPincode } = require('../utils/pincodes');

const CSV = [
  'circlename,regionname,divisionname,officename,pincode,officetype,delivery,district,statename,latitude,longitude',
  '"Gujarat Circle","Ahmedabad HQ Region","Ahmedabad City Division","Ambawadi Vistar S.O",380015,PO,Delivery,AHMADABAD,GUJARAT,NA,NA',
  '"Gujarat Circle","Ahmedabad HQ Region","Ahmedabad City Division","Satellite S.O",380015,PO,Delivery,AHMADABAD,GUJARAT,NA,NA',
  // A pincode listed under two districts: the delivery office's wins over two non-delivery ones.
  '"Telangana Circle","Hyderabad Region","Medak Division","A B.O",502247,BO,Non Delivery,MEDAK,TELANGANA,NA,NA',
  '"Telangana Circle","Hyderabad Region","Medak Division","B B.O",502247,BO,Non Delivery,MEDAK,TELANGANA,NA,NA',
  '"Telangana Circle","Hyderabad Region","Medak Division","C S.O",502247,PO,Delivery,SIDDIPET,TELANGANA,NA,NA',
  '"Telangana Circle","Hyderabad Region","Medak Division","D B.O",502247,BO,Delivery,NA,NA,NA,NA',
  '"Gujarat Circle","Vadodara Region","Valsad Division","Daman S.O",396210,PO,Delivery,DAMAN,"THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU",NA,NA',
  '"West Bengal Circle","Kolkata Region","Barasat Division","Office, ""Main""",700124,PO,Delivery,"24 PARAGANAS NORTH","WEST BENGAL",NA,NA',
  '"X Circle","X Region","X Division","Only NA",799999,BO,Delivery,NA,NA,NA,NA',
  '"X Circle","X Region","X Division","Bad pin",012345,BO,Delivery,X,Y,NA,NA',
  '',
].join('\n');

describe('scripts/buildPincodeData', () => {
  const out = buildFromCsv(CSV);
  const place = (pin) => (out.pins[pin] >= 0 ? out.places[out.pins[pin]] : out.pins[pin]);

  it('reads quoted fields, including a quote inside quotes', () => {
    expect(parseCsvLine('"a, b",1,"say ""hi"""')).toEqual(['a, b', '1', 'say "hi"']);
  });
  it('one entry per pincode; city spelt the way shoppers type it; state without "The"', () => {
    expect(out.count).toBe(5);
    expect(place('380015')).toEqual(['Ahmedabad', 'Gujarat']);
    expect(place('396210')).toEqual(['Daman', 'Dadra and Nagar Haveli and Daman and Diu']);
    expect(place('700124')).toEqual(['24 Paraganas North', 'West Bengal']);
  });
  it('a pincode under two districts takes the one with delivery offices', () => {
    expect(place('502247')).toEqual(['Siddipet', 'Telangana']);
  });
  it('a pincode listed without district or state is kept, with no place', () => {
    expect(place('799999')).toBe(-1);
    expect(out.pins).not.toHaveProperty('012345');
  });
  it('names', () => {
    expect(titleCase('BENGALURU URBAN')).toBe('Bengaluru');
    expect(titleCase('GAUTAM BUDDHA NAGAR')).toBe('Gautam Buddha Nagar');
    expect(stateName('JAMMU AND KASHMIR')).toBe('Jammu and Kashmir');
  });
});

describe('data/pincodes.json (shipped)', () => {
  const file = path.join(__dirname, '../data/pincodes.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));

  it('is the full India Post list, small enough to load on every server', () => {
    expect(data.source).toMatch(/India Post/);
    expect(data.count).toBeGreaterThan(19000);
    expect(Object.keys(data.pins)).toHaveLength(data.count);
    expect(fs.statSync(file).size).toBeLessThan(600 * 1024);
    for (const i of Object.values(data.pins)) expect(i === -1 || (i >= 0 && i < data.places.length)).toBe(true);
    expect(new Set(data.places.map((p) => p[1])).size).toBeGreaterThanOrEqual(36);
  });

  it.each([
    ['380015', 'Ahmedabad', 'Gujarat'],
    ['110001', 'New Delhi', 'Delhi'],
    ['560001', 'Bengaluru', 'Karnataka'],
    ['400001', 'Mumbai', 'Maharashtra'],
    ['700001', 'Kolkata', 'West Bengal'],
    ['395007', 'Surat', 'Gujarat'],
  ])('%s -> %s, %s', (pin, city, state) => {
    expect(lookupPincode(pin)).toEqual({ city, state });
  });

  it('unknown or malformed -> null', () => {
    for (const p of ['999999', '123456', '100000', '012345', '38001', '', null]) expect(lookupPincode(p)).toBeNull();
    expect(lookupPincode(' 380 015 ')).toEqual({ city: 'Ahmedabad', state: 'Gujarat' });
  });
});
