'use strict';

const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { onboardingState, setStep, completeOnboarding } = require('../utils/onboarding');
const guide = require('../services/setupGuide');

const router = express.Router();

/** GET /api/onboarding/:shopDomain -> { steps, doneCount, total, completed } */
router.get('/:shopDomain', requireAuth, requireStoreOwner, (req, res) => {
  res.json(onboardingState(req.store));
});

/** PUT /api/onboarding/:shopDomain/steps/:stepId  body { done: boolean } -> state */
router.put('/:shopDomain/steps/:stepId', requireAuth, requireStoreOwner, async (req, res) => {
  if (!req.body || typeof req.body.done !== 'boolean') {
    return res.status(400).json({ error: 'done must be true or false' });
  }
  try {
    return res.json(await setStep(req.store, String(req.params.stepId), req.body.done));
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    console.error('[onboarding] step save failed:', err.message);
    return res.status(500).json({ error: 'Could not save this step' });
  }
});

/** POST /api/onboarding/:shopDomain/complete -> state (finished or skipped) */
router.post('/:shopDomain/complete', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    return res.json(await completeOnboarding(req.store));
  } catch (err) {
    console.error('[onboarding] complete failed:', err.message);
    return res.status(500).json({ error: 'Could not save' });
  }
});

// ── Phase 180: the setup guide (services/setupGuide.js). Every answer is the whole guide. ──

/** Runs one change, then answers the guide. A thrown error with a status is the seller's to fix. */
const answer = (what, change) => async (req, res) => {
  try {
    if (change) await change(req);
    return res.json(await guide.getGuide(req.store));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(`[setup-guide] ${what} failed:`, err.message);
    return res.status(500).json({ error: what === 'load' ? 'Could not load the setup' : 'Could not save. Please try again.' });
  }
};

/** GET /api/onboarding/:shopDomain/guide -> { goals, other, picked, done, closed, values, can, own, ranges, … } */
router.get('/:shopDomain/guide', requireAuth, requireStoreOwner, answer('load'));

/** PUT …/guide/goals  body { goals: ['cod', …], other: 'text', something: bool } */
router.put('/:shopDomain/guide/goals', requireAuth, requireStoreOwner, answer('goals', (req) => guide.saveGoals(req.store, req.body || {})));

/** PUT …/guide/steps/:stepId  body { values, finish } — finish false saves the switches without ticking the step */
router.put('/:shopDomain/guide/steps/:stepId', requireAuth, requireStoreOwner, answer('step', (req) => (
  guide.saveStep(req.store, String(req.params.stepId), req.body && req.body.values, { finish: !(req.body && req.body.finish === false) })
)));

/** POST …/guide/close — finished or skipped */
router.post('/:shopDomain/guide/close', requireAuth, requireStoreOwner, answer('close', (req) => guide.closeGuide(req.store)));

module.exports = router;
