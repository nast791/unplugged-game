import { describe, expect, it } from 'vitest';
import { actionsFor, isEscapeStep } from '../../../bot/play/decide.js';
import { createState } from '../../fixtures/state.js';

/**
 * Отход при пустой руке или без защиты. Обычно шаг «выйти из-под удара» засчитывается, только если с
 * новой клетки мы тоже достаём врага («уйти, откуда бьёшь»). Без карт бить нечем, а без защиты (карт
 * `defense` / `hybrid`) нечем отвечать, поэтому такой шаг в этих случаях разрешён вне своей дистанции:
 * иначе клетки не попадают в перечень, и бот «завершает перемещение» под ударом
 * (вес `movePassIdle` = 10 против пустых клеток).
 */

const zone = cards => ({ visibility: [], cards });

const unit = (id, type, cell, hp, extra = {}) => ({
  id,
  name: id,
  type,
  move: 2,
  attackRange: 1,
  currentHp: hp,
  currentPosition: cell,
  ...extra,
});

const slot = (id, heroId, units, handCards = []) => ({
  id,
  name: id,
  order: id === '0' ? 1 : 2,
  heroId,
  placementReady: true,
  deck: zone([]),
  hand: zone(handCards),
  discard: zone([]),
  fighters: units,
});

/** Линия 1—2—3—4: герой на 2, враг на 3. Единственный выход из-под удара — клетка 1 (дистанция 2). */
const lineMap = {
  id: 'line',
  name: 'Line',
  nodes: [
    { id: 1, neighbors: [2], x: 0, y: 0 },
    { id: 2, neighbors: [1, 3], x: 1, y: 0 },
    { id: 3, neighbors: [2, 4], x: 2, y: 0 },
    { id: 4, neighbors: [3], x: 3, y: 0 },
  ],
};

const handCards = (count, { defense = false } = {}) => [
  ...(defense
    ? [{ id: 'shield', instanceId: 'shield_1', type: 'defense', value: 3, bonus: 1 }]
    : []),
  ...Array.from({ length: count }, (_, index) => ({
    id: `filler_${index}`,
    instanceId: `filler_${index}_1`,
    type: 'attack',
    value: 3,
    bonus: 1,
  })),
];

const position = (handSize, options = {}) => {
  const state = createState({
    map: lineMap,
    players: [
      slot('0', 'dorothy', [unit('dorothy', 'hero', 2, 13)], handCards(handSize, options)),
      slot('1', 'ifrit', [unit('ifrit', 'hero', 3, 14)]),
    ],
  });
  state.movement = { playerId: '0', budget: 2 };
  return state;
};

const escapeWeight = (handSize, options = {}) =>
  actionsFor(position(handSize, options), '0', { policy: 'trade' }).find(
    option => option.action.kind === 'cell' && String(option.action.id) === '1',
  )?.weight ?? 0;

describe('отход при пустой руке или без защиты', () => {
  it('без карт отход предлагается, даже если оттуда не достаём', () => {
    expect(escapeWeight(0)).toBeGreaterThan(0);
  });

  it('с атаками, но без защиты отход предлагается — отвечать на удар нечем', () => {
    expect(escapeWeight(3)).toBeGreaterThan(0);
  });

  it('с защитой в руке отход вне своей дистанции не предлагается', () => {
    expect(escapeWeight(3, { defense: true })).toBe(0);
  });

  it('при одной карте отход тоже разрешён — бить ею всё равно нечем', () => {
    expect(escapeWeight(1)).toBeGreaterThan(0);
  });
});

describe('классификация отхода', () => {
  const base = {
    improves: false,
    threatenedNow: 1,
    threatenedThere: 0,
    reachThere: 0,
    distance: 2,
    best: 1,
  };

  it('обычный отход: из-под удара в клетку, откуда бьём', () => {
    expect(isEscapeStep({ ...base, reachThere: 1 })).toBe(true);
  });

  it('не отход, если новая клетка тоже под ударом', () => {
    expect(isEscapeStep({ ...base, reachThere: 1, threatenedThere: 1 })).toBe(false);
  });

  it('не отход, если сейчас не под ударом', () => {
    expect(isEscapeStep({ ...base, reachThere: 1, threatenedNow: 0 })).toBe(false);
  });

  it('не отход, если шаг не удаляет от врага', () => {
    expect(isEscapeStep({ ...base, reachThere: 1, distance: 1 })).toBe(false);
  });

  it('не отход, если шаг вводит в дистанцию удара', () => {
    expect(isEscapeStep({ ...base, reachThere: 1, improves: true })).toBe(false);
  });

  it('без карт уход вне дистанции — отход', () => {
    expect(isEscapeStep({ ...base, starving: true })).toBe(true);
  });

  it('без карт, но из-под удара не выходим — не отход', () => {
    expect(isEscapeStep({ ...base, starving: true, threatenedThere: 1 })).toBe(false);
  });
});
