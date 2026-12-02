import { describe, expect, it } from 'vitest';
import { SET_COMBAT } from '#shared/actions/combat.js';
import { SET_STATUS } from '#shared/actions/status.js';
import { effectiveAttackRange, hasStatus, releaseStatuses } from '#shared/constants/statuses.js';
import { runFact, runLifecycle } from '#shared/core.js';
import { attackTargets } from '#shared/helpers/combat.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * «Ослепление» — статус без запретов: он не отнимает действие, а укорачивает руку. Дальность атаки
 * читают четыре места (подсветка цели, `FIGHTERS { reachableTo }`, `COMBAT { range }`, итог боя) и бот,
 * поэтому она считается одной функцией — `effectiveAttackRange`. Иначе подсветка предложила бы удар,
 * который бой не примет.
 *
 * С m02401 статус ещё и опускает значение выложенной карты на 1 (не ниже 0): и атакующей, и защитной.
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

/**
 * Срок `ownerTurnEnd` — это «до конца **его** хода», а не «до конца текущего»: статус, поставленный
 * в чужой ход, обязан пережить конец этого хода и сняться только у владельца бойца (замечание владельца:
 * «Шерсть в твоём стакане» слепила Анубиса и гасла в конце хода Евы).
 */
describe('срок статуса: до конца хода владельца бойца', () => {
  const beta = state => player(state, '1').fighters.find(fighter => fighter.id === 'beta');

  /** Конец хода игрока `playerId`: движок проходит хук `turnEnd` (там и снимаются сроки). */
  const endTurn = (state, playerId) => {
    state.turn = { ...state.turn, playerId };
    state.hook = 'turnEnd';
    return runLifecycle(state);
  };

  it('ослепление из чужого хода переживает конец хода Евы', () => {
    const state = createState();
    SET_STATUS(state, {
      playerId: '0',
      fighterIds: ['beta'],
      status: 'blinded',
      until: 'ownerTurnEnd',
    });

    endTurn(state, '0');

    expect(hasStatus(beta(state), 'blinded')).toBe(true);
    expect(effectiveAttackRange(beta(state))).toBe(1);
  });

  it('и снимается в конце хода Анубиса — своего владельца', () => {
    const state = createState();
    SET_STATUS(state, {
      playerId: '0',
      fighterIds: ['beta'],
      status: 'blinded',
      until: 'ownerTurnEnd',
    });

    endTurn(state, '0');
    endTurn(state, '1');

    expect(hasStatus(beta(state), 'blinded')).toBe(false);
  });

  it('«до конца текущего хода» снимается сразу, чей бы ход ни кончался', () => {
    const state = createState();
    SET_STATUS(state, { playerId: '0', fighterIds: ['beta'], status: 'blinded' });

    endTurn(state, '0');

    expect(hasStatus(beta(state), 'blinded')).toBe(false);
  });
});

/**
 * «Значения карт на 1 меньше, но не ниже 0» (m02401): поправка входит в число карты при объявлении
 * атаки и при выставлении защиты, до эффектов боя. Иначе выложенная карта ослеплённого считалась бы
 * по печатному значению, и статус оставался бы только запретом дальности.
 */
describe('«Ослепление»: значение выложенной карты на 1 меньше', () => {
  /** Карта без привязки к бойцу: атаковать может любой, поэтому атакующего выбирает игрок. */
  const anyAttack = (state, value) => {
    player(state, '0').hand.cards.push({
      id: 'any',
      instanceId: 'any_0',
      type: 'attack',
      value,
      bonus: 0,
    });
    return state;
  };

  const attackWith = (state, cardId) =>
    SET_COMBAT(state, { op: 'open', playerId: '0', cardId });

  it('атака ослеплённого бойца идёт на 1 меньше', () => {
    const state = anyAttack(rangedState(), 4);
    SET_STATUS(state, { playerId: '0', fighterIds: ['pawn'], status: 'blinded' });

    attackWith(state, 'any_0');
    SET_COMBAT(state, { op: 'attacker', fighterId: 'pawn' });

    expect(state.combat.attackerFighterId).toBe('pawn');
    expect(state.combat.attackValue).toBe(3);
  });

  it('без статуса — печатное значение, с ним — на 1 меньше', () => {
    const state = anyAttack(rangedState(), 4);

    attackWith(state, 'any_0');
    SET_COMBAT(state, { op: 'attacker', fighterId: 'alpha' });

    expect(state.combat.attackValue).toBe(4);
  });

  it('ниже нуля не опускается', () => {
    const state = anyAttack(rangedState(), 0);
    SET_STATUS(state, { playerId: '0', fighterIds: ['pawn'], status: 'blinded' });

    attackWith(state, 'any_0');
    SET_COMBAT(state, { op: 'attacker', fighterId: 'pawn' });

    expect(state.combat.attackValue).toBe(0);
  });

  it('защита ослеплённого тоже слабее на 1', () => {
    const state = rangedState();
    attackWith(state, 'atk_0');
    SET_STATUS(state, { playerId: '1', fighterIds: ['beta'], status: 'blinded' });

    SET_COMBAT(state, { op: 'defense', playerId: '1', cardId: 'bdef_0' });

    // василиск защищается картой 3, со статусом — 2
    expect(state.combat.defenseValue).toBe(2);
  });
});
