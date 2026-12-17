import { describe, expect, it } from 'vitest';
import { handSetupBonus, actionsFor } from '../../../bot/play/decide.js';
import { createState } from '../../fixtures/state.js';

const zone = cards => ({ visibility: [], cards });

const fighter = (id, type, cell, hp, extra = {}) => ({
  id,
  name: id,
  type,
  move: 2,
  attackRange: 1,
  currentHp: hp,
  hp,
  currentPosition: cell,
  ...extra,
});

// линия 1–2–3–4; земля одна, чтобы проверять именно «соседство»
const map = {
  id: 'setup-line',
  nodes: [1, 2, 3, 4].map(id => ({ id, neighbors: [id - 1, id + 1].filter(n => n >= 1 && n <= 4), terrain: 'field' })),
};

const stateOf = (hand = []) =>
  createState({
    map,
    players: [
      {
        id: '0',
        order: 1,
        heroId: 'dorothy',
        placementReady: true,
        deck: zone([]),
        hand: zone(hand),
        discard: zone([]),
        fighters: [fighter('dorothy', 'hero', 1, 13), fighter('toto', 'assistant', 2, 6, { group: 'toto' })],
      },
      {
        id: '1',
        order: 2,
        heroId: 'ifrit',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [fighter('ifrit', 'hero', 4, 15)],
      },
    ],
  });

describe('подготовка под карту из руки (M7, handSetup)', () => {
  it('клетка рядом со своим получает бонус, пока в руке карта «свой рядом»', () => {
    const weights = { handSetup: 2, setupAdjacent: 2, setupSameArea: 2, setupTargetTerrain: 2 };
    // Тото стоит на 2: клетка 3 рядом с ним, клетка 4 — нет
    const near = handSetupBonus(stateOf([{ id: 'dorothy_03' }]), '0', { id: 'dorothy' }, 3, weights);
    const far = handSetupBonus(stateOf([{ id: 'dorothy_03' }]), '0', { id: 'dorothy' }, 4, weights);
    expect(near).toBeGreaterThan(0);
    expect(far).toBe(0);
  });

  it('без гена подготовки бонуса нет', () => {
    const weights = { handSetup: 0, setupAdjacent: 2 };
    expect(handSetupBonus(stateOf([{ id: 'dorothy_03' }]), '0', { id: 'dorothy' }, 3, weights)).toBe(0);
  });

  it('без карт с позиционным условием бонуса нет', () => {
    const weights = { handSetup: 2, setupAdjacent: 2 };
    expect(handSetupBonus(stateOf([{ id: 'dorothy_06' }]), '0', { id: 'dorothy' }, 3, weights)).toBe(0);
  });

  /**
   * «Собрать пару заранее» — это **шаг**, а не перенос: до этой правки `handSetupBonus` работал только у
   * клетки телепорта, поэтому Тото не шёл вставать рядом, пока в руке лежала «Вдвоём не страшно».
   * Здесь проверяется само перечисление шагов: клетка, после которой условие выполнится, весит больше.
   */
  describe('подготовка на шаге', () => {
    // ромб: Дороти на 1, её клетки — 2 и 3; Тото на 4 (сосед 2), чужой герой на 5 (сосед 3)
    const diamond = {
      id: 'setup-diamond',
      nodes: [
        { id: 1, neighbors: [2, 3], terrain: 'field' },
        { id: 2, neighbors: [1, 4], terrain: 'field' },
        { id: 3, neighbors: [1, 5], terrain: 'field' },
        { id: 4, neighbors: [2], terrain: 'field' },
        { id: 5, neighbors: [3], terrain: 'field' },
      ],
    };

    const movingState = hand =>
      createState({
        map: diamond,
        turn: { playerId: '0', actionsLeft: 2 },
        _enteredHooks: { turn: true },
        players: [
          {
            id: '0',
            order: 1,
            heroId: 'dorothy',
            placementReady: true,
            deck: zone([{ id: 'dorothy_01' }]),
            hand: zone(hand),
            discard: zone([]),
            fighters: [
              fighter('dorothy', 'hero', 1, 13),
              fighter('toto', 'assistant', 4, 6, { group: 'toto' }),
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
            fighters: [fighter('ifrit', 'hero', 5, 15)],
          },
        ],
      });

    /** Вес шага на клетку в окне перемещения Дороти. */
    const stepWeight = (hand, cellId) => {
      const state = movingState(hand);
      state.movement = { playerId: '0', budget: 1 };
      const options = actionsFor(state, '0', { policy: 'trade' });
      return options.find(option => Number(option.action.id) === cellId)?.weight ?? 0;
    };

    it('с картой «свой рядом» шаг к своему телу дороже, чем без неё', () => {
      const withCard = stepWeight([{ id: 'dorothy_03' }], 2) - stepWeight([{ id: 'dorothy_06' }], 2);
      // клетка 3 рядом с чужим героем, а не со своим: подготовки там нет
      const other = stepWeight([{ id: 'dorothy_03' }], 3) - stepWeight([{ id: 'dorothy_06' }], 3);

      expect(withCard).toBeGreaterThan(0);
      expect(other).toBe(0);
    });
  });
});

describe('подготовка к карте, которой нужен враг на земле', () => {
  const iceMap = {
    id: 'setup-ice',
    nodes: [
      { id: 1, neighbors: [2], terrain: 'ice' },
      { id: 2, neighbors: [1], terrain: 'field' },
    ],
  };
  const state = createState({
    map: iceMap,
    players: [
      {
        id: '0',
        order: 1,
        heroId: 'snow-queen',
        placementReady: true,
        deck: zone([]),
        hand: zone([{ id: 'snow-queen_09' }]),
        discard: zone([]),
        fighters: [fighter('snow-queen', 'hero', 2, 16)],
      },
      {
        id: '1',
        order: 2,
        heroId: 'anubis',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [fighter('anubis', 'hero', 1, 13)],
      },
    ],
  });

  it('«враг на льду» не считается подготовкой своего шага', () => {
    // клетка 2 соседствует со льдом, но «Зеркало» ждёт на льду именно врага; его туда ставит перенос
    const weights = { handSetup: 2, setupTargetTerrain: 2 };
    expect(handSetupBonus(state, '0', { id: 'snow-queen' }, 2, weights)).toBe(0);
  });
});
