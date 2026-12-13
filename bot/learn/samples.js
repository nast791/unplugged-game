import { playDuel } from '../play/duel.js';
import { featuresOf, outsideWorth } from '../play/value.js';

/**
 * Партия с размеченными позициями для обучения оценки (`bot/learn/train.js`).
 *
 * Позиция — снимок признаков (`bot/play/value.js`) глазами того, кто в ней ходит, подпись — исход партии:
 * «я выиграл» / «я проиграл». Партии с поиском стоят секунды, поэтому сбор идёт в воркерах
 * (`bot/learn/parallel.js` → `runSampleGames`), а сюда вынесен только сам сбор: он нужен и воркеру, и
 * прогону в один процесс.
 *
 * **`offset`** — члены листа, которые не учатся (`outsideWorth`: `mechanicLoss`, перебор руки, цены роя и
 * статусов, §87–§88). Без них регрессия подбирала веса, не видя слагаемого, которым решается позиция:
 * точность падала (63,2% → 54,4%). Тренер прибавляет его к сумме **смещением**, а не весом.
 */
export const collectSamples = (spec, { sampleEvery = 2, ...rest } = {}) => {
  const samples = [];
  const report = playDuel({
    ...spec,
    ...rest,
    onStep: ({ step, state, playerId }) => {
      if (step % sampleEvery !== 0) return;
      samples.push({
        features: featuresOf(state, playerId),
        offset: outsideWorth(state, playerId),
        playerId: String(playerId),
      });
    },
  });

  // незавершённая партия подписи не даёт: у неё нет победителя, а угадывать исход нельзя
  if (report.status !== 'finished' || report.state.winner == null) return [];
  const winner = String(report.state.winner);
  return samples.map(sample => ({
    features: sample.features,
    offset: sample.offset,
    label: sample.playerId === winner ? 1 : 0,
  }));
};

export default collectSamples;
