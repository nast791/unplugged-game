import { describe, expect, it } from 'vitest';
import { resultStateOf } from '../../../app/composables/game/useGameHelpers.js';

/**
 * Состояние места в окне итогов: глаголы согласуются с родом героя, который погиб или выбыл,
 * а строку «добил/добила/добили» — с бойцом, нанёсшим последний удар.
 */
describe('состояние места в итогах', () => {
  const results = {
    players: [
      { playerId: 'p1', heroId: 'eva', heroName: 'Ева' },
      { playerId: 'p2', heroId: 'anubis', heroName: 'Анубис' },
    ],
  };

  it('жив, выбыл и погиб — по роду героя', () => {
    expect(resultStateOf(results, { alive: true, gender: 'female' })).toContain('Жива');
    expect(
      resultStateOf(results, {
        alive: false,
        resigned: true,
        resignReason: 'menu',
        gender: 'female',
      }),
    ).toContain('Выбыла: сдалась');
    expect(
      resultStateOf(results, {
        alive: false,
        resigned: true,
        resignReason: 'timeout',
        gender: 'female',
      }),
    ).toContain('Выбыла: время вышло');
    expect(resultStateOf(results, { alive: false, diedRound: 4, gender: 'female' })).toContain(
      'Погибла',
    );
  });

  it('«погибла» — по павшему, «добила» — по убийце', () => {
    const killer = {
      name: 'Амат',
      gender: 'female',
      plural: false,
    };
    const fallen = {
      alive: false,
      gender: 'female',
      diedRound: 4,
      diedBy: 'p2',
      diedByFighter: killer,
    };

    const text = resultStateOf(results, fallen);
    expect(text).toContain('Погибла');
    expect(text).toContain('добила Амат');
  });

  it('если рода в старом итоге нет — его даёт запасной резолвер', () => {
    const resolveGender = () => 'female';
    expect(resultStateOf(results, { alive: true, heroId: 'eva' }, undefined, resolveGender)).toBe(
      'Жива',
    );
  });
});
