import { describe, expect, it } from 'vitest';
import { defenseRevealNeeded } from '../../../app/composables/game/useGameSession.js';

/**
 * Ответ защитника-человека должен включать показ битвы: движок сначала ждёт переворота карт,
 * потом строку свойства и только затем открывает окно выбора цели. У клиента `phase` — это hook
 * партии (`turn`), поэтому проверка фазы «defense» здесь раньше молча выключала показ.
 */
describe('флаг показа битвы при защите', () => {
  it('защита человека без открытых окон включает показ', () => {
    expect(
      defenseRevealNeeded({
        mounted: true,
        combat: { stage: 'defense' },
        targeting: false,
        movement: false,
      }),
    ).toBe(true);
  });

  it('без смонтированного показа, в окне выбора или вне защиты показ не включается', () => {
    expect(
      defenseRevealNeeded({
        mounted: false,
        combat: { stage: 'defense' },
      }),
    ).toBe(false);
    expect(
      defenseRevealNeeded({
        mounted: true,
        combat: { stage: 'defense', choice: { playerId: '0' } },
      }),
    ).toBe(false);
    expect(
      defenseRevealNeeded({
        mounted: true,
        combat: { stage: 'defense' },
        targeting: true,
      }),
    ).toBe(false);
    expect(
      defenseRevealNeeded({
        mounted: true,
        combat: { stage: 'reveal' },
      }),
    ).toBe(false);
  });
});
