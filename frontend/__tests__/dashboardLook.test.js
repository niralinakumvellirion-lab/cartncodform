/**
 * Phase 74 — Dashboard text uses the soft Polaris tones, not near-black at heavy weights.
 */
const fs = require('fs');
const path = require('path');

const FILES = ['DashboardScreen.jsx', 'MoneyCard.jsx', 'ChannelCards.jsx', 'PushUsersPanel.jsx', 'DashboardHome.jsx', 'FirstVisit.jsx', 'FestivalEditor.jsx', 'ResultsChart.jsx', 'homeParts.jsx'];

describe('Dashboard look', () => {
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'app/admin/dashboard', f), 'utf8');
    it(`${f}: no near-black #111827 / #14532D text`, () => {
      expect(src).not.toMatch(/'#111827'/i);
      expect(src).not.toMatch(/'#14532D'/i);
    });
    it(`${f}: no 700/800 font weights`, () => {
      expect(src).not.toMatch(/fontWeight: [78]00\b/);
    });
  }
});
