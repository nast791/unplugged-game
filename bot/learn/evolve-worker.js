import { parentPort } from 'node:worker_threads';
import { playGenomeDuel } from './genome-game.js';

/** Воркер эволюции: одна партия с набором кандидата; ошибки `playGenomeDuel` приходят как `invalid`. */
parentPort.on('message', spec => {
  parentPort.postMessage(playGenomeDuel(spec));
});
