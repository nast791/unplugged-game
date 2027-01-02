import { describe, expect, it } from 'vitest';
import { actionsFor } from '../../../bot/play/decide.js';
import { createState, fighter } from '../../fixtures/state.js';

/**
 * Окно перемещения от эффекта «переместите **одного из двух**» (`oneOf`: «Помилование» Анубиса). Движок
 * откатывает первого бойца, когда шагает второй (`shared/actions/movement.js: rollbackOtherFighter`),
 * поэтому «поводил одного, поводил другого» — не ход, а возврат. Бот об этом не знал и квитался между
 * ними: окно не закрывалось, партия против компьютера не доходила до конца (сид 5, `ai.test.js`).
 */
const lineMap = {
  id: 'one-of-line',
  nodes: [1, 2, 3, 4, 5, 6].map(id => ({
    id,
    neighbors: [id - 1, id + 1].filter(entry => entry >= 1 && entry <= 6),
    terrain: 'desert',
  })),
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, type, cell, hp, extra = {}) => ({
  ...fighter({
    id,
    name: id,
    type,
    currentPosition: cell,
    currentHp: hp,
    move: 2,
    attackRange: 1,
  }),
  startHp: hp,
  ...extra,
});

/** Анубис на 2, Амат на 4, чужой герой на 6: первое «Помилование» уже сделано — Амат шагнула на 3. */
const popState = ({ active = 'amat' } = {}) =>
  createState({
    map: lineMap,
    turn: { playerId: '0', actionsLeft: 1 },
    _enteredHooks: { turn: true },
    players: [
      {
        id: '0',
        order: 1,
        heroId: 'anubis',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        items: [{ id: 'shroud', group: 'shroud', state: 'active', count: 1 }],
        fighters: [
          unit('anubis', 'hero', 2, 15, { attackRange: 2 }),
          unit('amat', 'assistant', 3, 8, { group: 'amat' }),
        ],
      },
      {
        id: '1',
        order: 2,
        heroId: 'ifrit',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [unit('ifrit', 'hero', 6, 15)],
      },
    ],
  });

const windowState = ({ active = 'amat' } = {}) => {
  const state = popState({ active });
  state.movement = {
    playerId: '0',
    budget: 2,
    teleport: true,
    oneOf: true,
    optional: true,
    fighters: ['anubis', 'amat'],
    origins: { amat: 4 },
    moves: [{ fighterId: 'amat', from: 4, to: 3 }],
    ...(active == null ? {} : { activeFighterId: active }),
  };
  return state;
};

const cellsOf = (state, fighterId) =>
  actionsFor(state, '0', { policy: 'trade' })
    .filter(option => option.action.kind === 'cell' && option.action.fighterId === fighterId)
    .map(option => Number(option.action.id));

/**
 * Окно эффекта на двух бойцов, один из которых заморожен. Движок оставляет подвижным только Амат,
 * поэтому подставляет её клетки; Анубис остаётся в списке окна, но `PICK` за него движок отклонит.
 */
const frozenEffectState = () => {
  const state = popState();
  state.players[0].fighters[0].statuses = { frozen: { until: 'turnEnd' } };
  state.movement = {
    playerId: '0',
    budget: 2,
    throughEnemies: true,
    optional: true,
    fighters: ['anubis', 'amat'],
    origins: { anubis: 2, amat: 3 },
    moves: [],
    source: 'dorothy_10',
  };
  return state;
};

describe('окно перемещения «одного из двух»', () => {
  it('после первого шага двигают только того, кого уже повели', () => {
    const options = windowState({ active: 'amat' });

    // Амат уже на 3 и может дойти до 2 (радиус 2 от истока 4)
    expect(cellsOf(options, 'amat').length).toBeGreaterThan(0);
    // Анубис в этом окне не предлагается: его шаг вернул бы Амат на 4
    expect(cellsOf(options, 'anubis')).toEqual([]);
  });

  it('до первого шага выбор есть у обоих бойцов', () => {
    const options = windowState({ active: null });

    expect(cellsOf(options, 'amat').length).toBeGreaterThan(0);
    expect(cellsOf(options, 'anubis').length).toBeGreaterThan(0);
  });

  it('отказ от эффекта остаётся доступным всегда', () => {
    const options = actionsFor(windowState({ active: 'amat' }), '0', {
      policy: 'trade',
      skipAllowed: true,
    });
    expect(options.some(option => option.action.type === 'UI_OK')).toBe(true);
  });

  it('замороженному бойцу окно эффекта не отдаёт клетки второго', () => {
    const options = frozenEffectState();

    expect(cellsOf(options, 'anubis')).toEqual([]);
    expect(cellsOf(options, 'amat').length).toBeGreaterThan(0);
  });
});

/**
 * «Тыгыдык в три ночи» (Ева): пошаговое перемещение сквозь врагов. Занятая врагом клетка — транзит,
 * и бот обязан её видеть: без этого Ева останавливалась перед строем и «Закончить эффект» не
 * проходила через врагов.
 */
const tygykMap = {
  id: 'tygyk-line',
  nodes: [1, 2, 3, 4].map(id => ({
    id,
    neighbors: [id - 1, id + 1].filter(entry => entry >= 1 && entry <= 4),
    terrain: 'desert',
  })),
};

/** Ева на 1, чужой герой на 2, окно «Тыгыдыка» на 4 шага сквозь врагов. */
const tygykState = () => {
  const state = createState({
    map: tygykMap,
    turn: { playerId: '0', actionsLeft: 2 },
    _enteredHooks: { turn: true },
    players: [
      {
        id: '0',
        order: 1,
        heroId: 'eva',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [unit('eva', 'hero', 1, 9)],
      },
      {
        id: '1',
        order: 2,
        heroId: 'anubis',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [unit('foe', 'hero', 2, 10, { attackRange: 3 })],
      },
    ],
  });
  state.movement = {
    playerId: '0',
    budget: 4,
    throughEnemies: true,
    stepwise: true,
    fighters: ['eva'],
    origins: { eva: 1 },
    moves: [],
    source: 'eva_11',
  };
  return state;
};

describe('«Тыгыдык»: бот идёт сквозь врагов', () => {
  it('предлагает шаг на занятую врагом клетку', () => {
    const options = actionsFor(tygykState(), '0', { policy: 'trade' });
    const toFoe = options.find(
      option =>
        option.action.kind === 'cell' &&
        String(option.action.fighterId) === 'eva' &&
        String(option.action.id) === '2',
    );

    expect(toFoe).toBeTruthy();
    expect(toFoe.weight).toBeGreaterThan(0);
  });
});
