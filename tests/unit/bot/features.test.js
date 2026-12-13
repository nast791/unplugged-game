import { describe, expect, it } from 'vitest';
import {
  chokePoints,
  enemiesInArea,
  heroAreaCells,
  rivalHandSize,
  stateFeatures,
  threatMap,
  zoneExits,
} from '../../../bot/play/features.js';
import { createState } from '../../fixtures/state.js';

const nodes = [
  { id: 1, neighbors: [2], terrain: 'field', x: 0, y: 0 },
  { id: 2, neighbors: [1, 3], terrain: 'field', x: 1, y: 0 },
  { id: 3, neighbors: [2, 4], terrain: 'sand', x: 2, y: 0 },
  { id: 4, neighbors: [3, 5], terrain: 'sand', x: 3, y: 0 },
  { id: 5, neighbors: [4], terrain: 'sand', x: 4, y: 0 },
];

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

const stateWith = ({ heroCell = 2, enemyCell = 3, enemyHp = 10 } = {}) =>
  createState({
    map: { id: 'line', name: 'Line', nodes },
    players: [
      {
        id: '0',
        name: 'A',
        order: 1,
        heroId: 'anubis',
        placementReady: true,
        deck: { visibility: [], cards: [] },
        hand: { visibility: [], cards: [{ id: 'x1' }, { id: 'x2' }] },
        discard: { visibility: [], cards: [] },
        fighters: [unit('hero', 'hero', heroCell, 14)],
      },
      {
        id: '1',
        name: 'B',
        order: 2,
        heroId: 'ifrit',
        placementReady: true,
        deck: { visibility: [], cards: [] },
        hand: { visibility: [], cards: [{ id: 'y1' }] },
        discard: { visibility: [], cards: [] },
        fighters: [unit('foe', 'hero', enemyCell, enemyHp)],
      },
    ],
  });

describe('признаки состояния (M4)', () => {
  it('чужая рука считается размером, а не содержимым', () => {
    const state = stateWith();
    expect(rivalHandSize(state, '0')).toBe(1);
    expect(rivalHandSize(state, '1')).toBe(2);
  });

  it('область героя — земля его клетки', () => {
    // герой на 2 (field): область — 1 и 2, песок в неё не входит
    expect(heroAreaCells(stateWith(), '0')).toEqual(['1', '2']);
    expect(heroAreaCells(stateWith({ heroCell: 3 }), '0')).toEqual(['3', '4', '5']);
  });

  it('под ударом — только те, кого достают', () => {
    const near = stateWith({ heroCell: 2, enemyCell: 3 });
    expect(threatMap(near, '0').hero).toBeGreaterThan(0);
    const far = stateWith({ heroCell: 1, enemyCell: 5 });
    // дальность 1: с клетки 5 герой на 1 недосягаем
    expect(threatMap(far, '0').hero).toBe(0);
  });

  it('плотность и выходы: враг в моей области, выход один', () => {
    // герой на 4 (песок), враг на 3: он в области, и единственный выход — клетка 2 (поле)
    const state = stateWith({ heroCell: 4, enemyCell: 3 });
    expect(enemiesInArea(state, '0')).toBe(1);
    expect(zoneExits(state, '0')).toBe(1);
    // враг на 4 в песчаном тупике: выходов из области нет вовсе
    expect(zoneExits(stateWith({ heroCell: 3, enemyCell: 4 }), '0')).toBe(0);
  });

  it('узкие места рядом с героем считаются', () => {
    expect(chokePoints(stateWith({ heroCell: 3 }), '0')).toBeGreaterThan(0);
  });

  it('набор целиком кладётся в ситуацию', () => {
    const features = stateFeatures(stateWith(), '0');
    expect(Object.keys(features).sort()).toEqual([
      'area',
      'chokePoints',
      'enemiesInArea',
      'rivalHand',
      'threatened',
      'zoneExits',
    ]);
  });
});
