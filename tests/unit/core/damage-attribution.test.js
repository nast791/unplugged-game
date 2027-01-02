import { describe, expect, it } from 'vitest';
import { SET_HEALTH } from '#shared/actions/health.js';
import { damagedSince, healthSnapshot, hurtSince } from '#shared/helpers/damage.js';
import { createState, fighter, player } from '../../fixtures/state.js';

/**
 * Смерть свиты вместе с героем — не урон свойства. Иначе окно битвы приписывает карте чужие цифры:
 * «Немой приговор» нанёс герою 4 (снял 3), а в результате появились ещё две вороны по 1 урона,
 * которых карта не касалась (замечание владельца, `game_mx0fkuc1_44w11w`).
 */
const retinueState = () => {
  const state = createState();
  const me = player(state, '0');
  me.fighters = [
    fighter({ id: 'hero', name: 'Герой', type: 'hero', currentPosition: 8, currentHp: 3 }),
    fighter({ id: 'crow_1', name: 'Ворона', type: 'assistant', currentPosition: 9, currentHp: 1 }),
    fighter({ id: 'crow_2', name: 'Ворона', type: 'assistant', currentPosition: 10, currentHp: 1 }),
  ];
  return state;
};

describe('урон свойства: свита, ушедшая с героем, не считается уроном', () => {
  it('герой убит — в урон шага попадает только его здоровье', () => {
    const state = retinueState();
    const before = healthSnapshot(state);

    SET_HEALTH(state, { fighterId: 'hero', delta: -10, playerId: '1' });

    const me = player(state, '0');
    expect(me.fighters).toEqual([]);
    expect(me.lost.map(entry => entry.id)).toEqual(['hero', 'crow_1', 'crow_2']);
    expect(me.lost.filter(entry => entry.removedWithHero).map(entry => entry.id)).toEqual([
      'crow_1',
      'crow_2',
    ]);

    // 3 здоровья героя, а не 3 + 1 + 1
    expect(damagedSince(state, before)).toBe(3);
    expect(hurtSince(state, before)).toEqual([{ fighterId: 'hero', amount: 3, hp: 0 }]);
  });

  it('обычная смерть помощника по-прежнему считается уроном', () => {
    const state = retinueState();
    const before = healthSnapshot(state);

    SET_HEALTH(state, { fighterId: 'crow_1', delta: -10, playerId: '1' });

    expect(damagedSince(state, before)).toBe(1);
    expect(hurtSince(state, before)).toEqual([{ fighterId: 'crow_1', amount: 1, hp: 0 }]);
  });
});
