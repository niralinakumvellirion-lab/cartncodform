'use strict';

// Stands in for services/automaticMessages in poller tests that run without a database: nothing is switched off or
// over a limit, and the words come from the (mocked) AI service.
module.exports = {
  blockReason: async () => null,
  overLimit: async () => null,
  configOf: async () => null,
  wordsFor: (store, signalType, way) => Promise.resolve()
    .then(() => require('../../services/aiService').generateCopy(store, signalType, null, way))
    .catch(() => require('../../utils/signalCopy').fallbackCopy(signalType, way)),
};
