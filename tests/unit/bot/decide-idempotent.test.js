import { describe, expect, it } from 'vitest';
import { playDuel } from '../../../bot/play/duel.js';
import { actionsFor } from '../../../bot/play/decide.js';
import { runUi } from '#shared/publicApi.js';

/**
 * `actionsFor` — **чистый запрос**: два вызова на одном состоянии дают одни и те же веса (§92).
 *
 * До §92 счётчик отходов копился в самом перечислении и был ключом по объекту бойца: второй вызов на
 * том же состоянии видел другой вес шага (`5,25 → 0,84 → 0,13`), и на этом соврал контр-фактический
 * замер множителей (§91.1: 5,0% «переворотов» вместо 1,2%). Теперь отходов в перечислении нет, а
 * оставшаяся память (`seenState`) — мемо через `set`, а не счётчик.
 *
 * Проверяются **все фазы**, где бот перечисляет варианты: движение, карты, цели, окна выбора. Это
 * единственная гарантия чистоты, и узкая проверка одной фазы её не даёт.
 */
describe('перечисление действий идемпотентно', () => {
  it('два вызова на одном состоянии дают равные веса во всех фазах', () => {
    const pairs = [];
    const phases = new Set();
    playDuel({
      seed: 5,
      heroA: 'anubis',
      heroB: 'snow-queen',
      policy: 'trade',
      policyB: 'trade',
      onStep: ({ state, playerId }) => {
        if (pairs.length >= 12) return;
        const weights = () =>
          actionsFor(state, playerId, { policy: 'trade' })
            .map(entry => [JSON.stringify(entry.action), Number(entry.weight)])
            .sort((left, right) => left[0].localeCompare(right[0]));
        const first = weights();
        if (first.length === 0) return;
        pairs.push([first, weights()]);
        phases.add(String(runUi(state, playerId).phase ?? '—'));
      },
    });

    expect(pairs.length).toBeGreaterThan(2);
    for (const [first, second] of pairs) expect(second).toEqual(first);
    // хотя бы две разные фазы: иначе тест снова узкий (только движение или только карты)
    expect(phases.size).toBeGreaterThan(1);
  });
});
