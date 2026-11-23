import { describe, expect, it } from 'vitest';
import { SET_STATUS } from '#shared/actions/status.js';
import { effectiveAttackRange, releaseStatuses } from '#shared/constants/statuses.js';
import { runFact } from '#shared/core.js';
import { attackTargets } from '#shared/helpers/combat.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * «Ослепление» — статус без запретов: он не отнимает действие, а укорачивает руку. Дальность атаки
 * читают четыре места (подсветка цели, `FIGHTERS { reachableTo }`, `COMBAT { range }`, итог боя) и бот,
 * поэтому она считается одной функцией — `effectiveAttackRange`. Иначе подсветка предложила бы удар,
 * который бой не примет.
 */

const alpha = state => player(state, '0').fighters.find(fighter => fighter.id === 'alpha');

/** Линия из трёх клеток: альфа на 8, бета на 10 — расстояние 2, дальнику по силам, ближнику нет. */
const rangedState = () => {
  const state = createState();
  Object.assign(alpha(state), { attackRange: 3 });
  return state;
};

const reachesBeta = state =>
  runFact(
    state,
    'FIGHTERS',
    { fighterIds: ['alpha'], reachableTo: 'beta', min: 1 },
    { playerId: '0' },
  ).ok;

const blind = (state, value = true) =>
  SET_STATUS(state, { playerId: '0', fighterIds: ['alpha'], status: 'blinded', value });

describe('effectiveAttackRange: дальность с поправкой на статусы', () => {
  it('без статусов — как записано у бойца', () => {
    expect(effectiveAttackRange({ attackRange: 3 })).toBe(3);
    expect(effectiveAttackRange({ attackRange: 1 })).toBe(1);
    // мусор и пустое поле — ближний бой, а не ноль
    expect(effectiveAttackRange({})).toBe(1);
    expect(effectiveAttackRange(null)).toBe(1);
  });

  it('«Ослепление» сводит любую дальность к 1', () => {
    expect(
      effectiveAttackRange({ attackRange: 3, statuses: { blinded: { until: 'turnEnd' } } }),
    ).toBe(1);
    // старый вид записи (`blinded: true` прямо на бойце) читается так же
    expect(effectiveAttackRange({ attackRange: 3, blinded: true })).toBe(1);
  });

  it('другие статусы дальность не трогают', () => {
    expect(effectiveAttackRange({ attackRange: 3, frozen: true })).toBe(3);
    expect(
      effectiveAttackRange({ attackRange: 3, statuses: { frozen: { until: 'turnEnd' } } }),
    ).toBe(3);
  });
});

describe('«Ослепление» в движке: достаёт только соседнюю клетку', () => {
  it('дальник на расстоянии 2 достаёт цель, ослеплённый — нет', () => {
    const state = rangedState();

    expect(reachesBeta(state)).toBe(true);
    expect(attackTargets(state, '0', 'alpha').map(entry => entry.fighterId)).toEqual(['beta']);

    blind(state);

    expect(reachesBeta(state)).toBe(false);
    expect(attackTargets(state, '0', 'alpha')).toEqual([]);
  });

  it('снятие статуса возвращает дальность', () => {
    const state = rangedState();
    blind(state);

    SET_STATUS(state, { playerId: '0', fighterIds: ['alpha'], status: 'blinded', value: false });

    expect(reachesBeta(state)).toBe(true);
  });

  it('срок статуса — как у любого другого: конец хода снимает ослепление', () => {
    const state = rangedState();
    blind(state);

    expect(releaseStatuses(alpha(state), { playerId: '0', ownerId: '0' })).toEqual(['blinded']);
    expect(reachesBeta(state)).toBe(true);
  });

  it('ближний бой ослепление не ломает: соседняя цель достаётся по-прежнему', () => {
    const state = createState();
    const pawn = player(state, '0').fighters.find(fighter => fighter.id === 'pawn');

    SET_STATUS(state, { playerId: '0', fighterIds: ['pawn'], status: 'blinded', value: true });

    expect(effectiveAttackRange(pawn)).toBe(1);
    // паун стоит на 9, бета на 10 — расстояние 1
    expect(
      runFact(
        state,
        'FIGHTERS',
        { fighterIds: ['pawn'], reachableTo: 'beta', min: 1 },
        { playerId: '0' },
      ).ok,
    ).toBe(true);
  });
});
