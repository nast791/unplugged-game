import { describe, expect, it } from 'vitest';
import { runLifecycle } from '#shared/publicApi.js';
import dorothy from '../../../server/content/heroes/dorothy/index.js';
import { actionsFor } from '../../../bot/play/decide.js';
import { createState, fighter, PHASES } from '../../fixtures/state.js';

/**
 * Обмен Дороти и Тото в конце хода — **необязательный**. Если он не улучшает позицию, бот должен
 * отказаться: раньше база «бесплатного обмена» совпадала с весом отказа, и на нулевом приросте бот
 * менял пару каждый ход, топчась вместо удара (замечание владельца по `game_mx0fkuc1_44w11w`).
 */
const starMap = {
  id: 'swap-star',
  nodes: [
    { id: 10, neighbors: [11, 12], terrain: 'ice', x: 0, y: 0 },
    { id: 11, neighbors: [10, 13], terrain: 'ice', x: 1, y: 0 },
    { id: 12, neighbors: [10, 13], terrain: 'ice', x: 1, y: 1 },
    { id: 13, neighbors: [11, 12], terrain: 'ice', x: 2, y: 0 },
  ],
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, cell, hp, extra = {}) => ({
  ...fighter({
    id,
    name: id,
    type: 'hero',
    currentPosition: cell,
    currentHp: hp,
    move: 2,
    attackRange: 1,
  }),
  startHp: hp,
  ...extra,
});

const state = ({ foes = [] } = {}) => {
  const s = createState({
    phase: PHASES.turnEnd,
    actionsLeft: 0,
    map: starMap,
    players: [
      {
        id: '0',
        name: 'Дороти',
        order: 1,
        placementReady: true,
        heroId: 'dorothy',
        skill: dorothy.skill,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [
          unit('dorothy', 11, 13),
          unit('toto', 12, 6, { type: 'assistant', group: 'toto' }),
        ],
      },
      {
        id: '1',
        name: 'Бета',
        order: 2,
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        // врагов на карте нет: танковой части (`swapThreat`) взяться не от чего
        fighters: foes,
      },
    ],
    turn: { index: 3, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });
  return runLifecycle(s);
};

describe('обмен Дороти с Тото: отказ при нулевом приросте', () => {
  it('окно открыто, но отказ весит больше обмена', () => {
    const s = state();
    expect(s.targeting?.source).toBe('dorothy_skill');
    expect(s.targeting?.required).toBe(false);

    const options = actionsFor(s, '0', { policy: 'trade' });
    const refuse = options.find(entry => entry.action.type === 'UI_OK');
    const swaps = options.filter(entry => entry.action.type === 'PICK');
    expect(refuse).toBeTruthy();
    expect(swaps.length).toBe(2);
    expect(refuse.weight).toBeGreaterThan(Math.max(...swaps.map(entry => entry.weight)));
  });

  it('герой под ударом: обмен получает танковую надбавку (M6)', () => {
    // враг бьёт на 3 и стоит рядом с Дороти: обмен телом принимает удар, и это уже выгоднее отказа
    const threat = state({ foes: [unit('beta', 13, 16, { attackRange: 3 })] });
    const options = actionsFor(threat, '0', { policy: 'trade' });
    const refuse = options.find(entry => entry.action.type === 'UI_OK');
    const swaps = options.filter(entry => entry.action.type === 'PICK');
    expect(swaps.length).toBe(2);
    expect(Math.max(...swaps.map(entry => entry.weight))).toBeGreaterThan(refuse.weight);
  });
});
