// Phase 116: push-stats also returns the push subscriber count, the same one Plans shows.
const fs = require('fs');
const path = require('path');

test('push-stats returns subscribers counted like planUsage', () => {
  const src = fs.readFileSync(path.join(__dirname, '../routes/profiles.js'), 'utf8');
  const usage = fs.readFileSync(path.join(__dirname, '../utils/planUsage.js'), 'utf8');
  expect(usage).toContain("subscribers: (shop) => CustomerPushSubscription.countDocuments({ shopDomain: shop })");
  expect(src).toMatch(/require\('\.\.\/models\/CustomerPushSubscription'\)\.countDocuments\(\{ shopDomain: shop \}\)/);
  expect(src).toMatch(/return res\.json\(\{\s*subscribers,/);
});
