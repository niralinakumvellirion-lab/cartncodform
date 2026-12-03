/**
 * Phase 60 — Email templates in the simple design: numbered sections with plain summaries (one open at a time)
 * and the dark Unsaved changes bar at the top.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';

jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('') }));

// eslint-disable-next-line import/first
import EmailTemplatesScreen, { sectionSummaries } from '../app/admin/screens/EmailTemplates';

const TEMPLATE = { _id: 't1', name: 'Diwali sale', type: 'special_offer', subject: 'Diwali offer inside', body: 'Hello', offerText: '', imageUrl: null };

beforeEach(() => {
  jest.clearAllMocks();
  apiGet.mockImplementation((url) => {
    if (url.includes('/email-templates')) return Promise.resolve({ templates: [TEMPLATE] });
    return Promise.resolve({ store: { shopName: 'Demo', primaryColor: '#123456' } });
  });
  apiSend.mockImplementation((url, method, body) => Promise.resolve({ template: { ...TEMPLATE, ...body, _id: 't1' } }));
});

describe('summaries', () => {
  const layoutInfo = [{ k: 'hero', n: 'Hero', d: 'Big photo first' }, { k: 'poster', n: 'Poster', d: 'Giant offer' }];
  it('read plainly', () => {
    const s = sectionSummaries({
      draft: { type: 'special_offer', subject: 'Big sale', imageUrl: 'x', layout: 'poster', hFont: 'georgia' },
      store: {}, layoutInfo, fonts: { georgia: { n: 'Classic serif' } }, selectedId: 't1', dirty: false,
    });
    expect(s).toEqual({
      photo: 'Photo added', layout: 'Poster · Giant offer', colours: 'Your store colour', fonts: 'Classic serif',
      words: 'Subject: “Big sale”', send: 'Send a test, or send to your customers',
    });
  });
  it('fall back to the type default, the store colour and the save hints', () => {
    const s = sectionSummaries({ draft: { type: 'normal' }, store: { primaryColor: '#111111' }, layoutInfo, defaultLayoutByType: { normal: 'hero' }, selectedId: null });
    expect(s.layout).toBe('Hero · Big photo first');
    expect(s.colours).toBe('#111111');
    expect(s.photo).toBe('No photo yet');
    expect(s.words).toBe('Add a subject and a message');
    expect(s.send).toBe('Save the template first');
    expect(sectionSummaries({ draft: {}, selectedId: 't1', dirty: true }).send).toBe('Save your changes first');
  });
});

describe('source', () => {
  const src = fs.readFileSync(path.join(__dirname, '../app/admin/screens/EmailTemplates.jsx'), 'utf8');
  it('six numbered sections, one open at a time, and the dark bar replaces the old chip', () => {
    for (const id of ['photo', 'layout', 'colours', 'fonts', 'words', 'send']) {
      expect(src).toContain(`open={openCard === '${id}'}`);
    }
    expect(src).toContain('aria-label="Unsaved changes"');
    expect(src).toContain("isNew && !dirty ? 'New template — not saved yet' : 'Unsaved changes'");
    expect(src).not.toMatch(/background: '#fffbeb', color: '#b45309'/);
    expect(src).not.toMatch(/get more clicks/);
  });
});
