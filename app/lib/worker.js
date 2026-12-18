'use strict';
// Runs one job (lib/port.js) off the app's main thread; posts its events, then { type: 'done' } or { type: 'failed' }.
const { parentPort, workerData } = require('worker_threads');
const { run } = require('./port');

run(workerData, e => parentPort.postMessage(e))
  .then(r => parentPort.postMessage({ type: 'done', ...r }))
  .catch(e => parentPort.postMessage({ type: 'failed', message: e.message }));
