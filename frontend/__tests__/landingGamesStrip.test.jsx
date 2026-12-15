/**
 * Landing page, chapter 06: all seven Play & win games shown at once in a moving strip of phones
 * (the hero's wave flow), so visitors see there are games without pressing anything.
 */
import { render } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import Journey from '../app/components/landing/Journey';
import { GAMES } from '../app/components/landing/gameScreens';
import { GAMES as APP_GAMES } from '../app/admin/screens/PlayWinPreview';

const src = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

describe('games strip', () => {
  let strip;
  beforeAll(() => {
    const { container } = render(<Journey />);
    strip = container.querySelector('#first-visits [aria-label="The seven Play and win games"]');
  });

  it('shows every game the app has, by its name in the app, with luck or skill', () => {
    expect(GAMES.map((g) => g.key).sort()).toEqual(APP_GAMES.map(([k]) => k).sort());
    GAMES.forEach((g) => {
      const [, , title, , kind] = APP_GAMES.find(([k]) => k === g.key);
      expect(g.label).toBe(title);
      expect(g.kind).toBe(kind === 'luck' ? 'Luck' : 'Skill');
    });
    expect(GAMES.filter((g) => g.kind === 'Luck')).toHaveLength(3);
    expect(GAMES.filter((g) => g.kind === 'Skill')).toHaveLength(4);
  });

  it('is in the games chapter, one phone per game (drawn twice so the line never runs out)', () => {
    expect(strip).not.toBeNull();
    const captions = [...strip.querySelectorAll(':scope > div:not([aria-hidden]) > p > span:first-child')].map((s) => s.textContent);
    expect(captions).toEqual(GAMES.map((g) => g.label));
    expect(strip.querySelectorAll(':scope > [aria-hidden="true"]')).toHaveLength(GAMES.length);
    // Each phone plays its game: something of the game is on its screen.
    expect(strip.textContent).toContain('SPIN');
    expect(strip.textContent).toContain('GET MY CARD');
    expect(strip.textContent).toContain('Every box wins.');
    expect(strip.textContent).toContain('Remember it…');
    expect(strip.textContent).toMatch(/Gaps/);
  });

  it('replaces the single playable phone and its "Play" button', () => {
    const journey = src('app/components/landing/Journey.jsx');
    expect(journey).not.toMatch(/<GamesPlayground/);
    expect(journey).toMatch(/<WaveStream steps=\{GAMES\}/);
  });

  it('the game phones are not links: there is nothing to open', () => {
    const { container } = render(<Journey />);
    expect(container.querySelector('#first-visits a[href]')).toBeNull();
  });
});
