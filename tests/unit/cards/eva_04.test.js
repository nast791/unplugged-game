/**
 * Карта eva_04 «Мастер акупунктуры» — атака 3/2.
 * ПОСЛЕ БИТВЫ: 1 урон каждому бойцу противника в области Евы, 2 урона — если жетон жизни уже потрачен.
 * Проверяем ступени по состоянию жетона (срабатывает одна, а не обе), область Евы и взаимодействие
 * с возвратом «Девять жизней»: после возврата жетон потрачен, и карта бьёт на 2.
 */
import { describe, expect, it } from 'vitest';
import { SET_HEALTH } from '#shared/actions/health.js';
import { isMoment } from '#shared/constants/moments.js';
import { promotePendingTargeting } from '#shared/helpers/targeting.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import eva from '../../../server/content/heroes/eva/index.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_04');

/**
 * Линия 8—9—10—11—12. Область Евы — пустыня: клетки 8, 9 и 12. Вода 10 и лес 11 в неё не входят.
 * Бета стоит вплотную на 8 (её и бьют), Дельта — в той же пустыне на 12, Гамма — в лесу на 11.
 */
const lineMap = {
  id: 'eva-line',
  name: 'Eva line',
  nodes: [
    { id: 8, terrain: 'desert' },
    { id: 9, terrain: 'desert' },
    { id: 10, terrain: 'water' },
    { id: 11, terrain: 'forest' },
    { id: 12, terrain: 'desert' },
  ].map((node, index, list) => ({
    ...node,
    x: index,
    y: 0,
    neighbors: [list[index - 1]?.id, list[index + 1]?.id].filter(id => id != null),
  })),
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

const slot = (id, name, order, fighters, hand = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(hand),
  discard: zone([]),
  fighters,
});

/** Один жетон жизни, как в паке: активен — возврат доступен, потрачен — «Мастер» бьёт на 2. */
const lifeToken = spent => ({
  ...structuredClone(eva.items[0]),
  id: 'life_1',
  group: 'life',
  copies: 1,
  state: spent ? 'inactive' : 'active',
});

/**
 * Ева держит «Мастер акупунктуры» и бьёт Бету. `tokenSpent` — жетон жизни уже потрачен.
 * `withSkill` — у Евы лежит умение «Девять жизней» (нужно тесту про возврат).
 */
const buildState = ({ tokenSpent = false, withSkill = false, actionsLeft = 2 } = {}) => {
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_04_1' }],
      ),
      slot('1', 'Бета', 2, [
        unit('beta', 8, 13),
        unit('delta', 12, 4, { type: 'assistant' }),
        unit('gamma', 11, 4, { type: 'assistant' }),
      ]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft },
    _enteredHooks: { gameStart: true, turn: true },
  });

  player(state, '0').items = [lifeToken(tokenSpent)];
  if (withSkill) player(state, '0').skill = structuredClone(eva.skill);
  return state;
};

const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'eva_04_1',
    playerId: '0',
  });

  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

const tokenState = state =>
  player(state, '0').items.find(item => item.group === 'life')?.state;

/** Шаги очереди боя этой карты в моменте «после битвы»: у карты две взаимоисключающие ступени. */
const afterCombatSteps = state =>
  (state.lastCombat?.effects ?? []).filter(
    entry => entry.cardId === 'eva_04_1' && entry.moment === 'afterCombat',
  );

describe('карта eva_04 «Мастер акупунктуры»', () => {
  it('описана двумя ступенями по состоянию жетона жизни', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['afterCombat', 'afterCombat']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'attack',
      value: 3,
      bonus: 2,
      quantity: 2,
      fighter: 'eva',
    });
    expect(card.rules[0].when[0]).toMatchObject({
      fact: 'ITEMS',
      params: { group: 'life', state: 'inactive', min: 1 },
    });
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_HEALTH',
      fighterIds: '$foes',
      damage: 2,
    });
    expect(card.rules[1].when[0]).toMatchObject({
      fact: 'ITEMS',
      params: { group: 'life', state: 'active', min: 1 },
    });
    expect(card.rules[1].then[0]).toMatchObject({
      action: 'SET_HEALTH',
      fighterIds: '$foes',
      damage: 1,
    });
    // обе ступени бьют бойцов противника в области Евы
    for (const rule of card.rules) {
      expect(rule.when[1]).toMatchObject({
        fact: 'FIGHTERS',
        params: { side: 'opponent', areaOf: 'eva' },
        var: 'foes',
        min: 1,
      });
    }
  });

  it('жетон активен: 1 урон всем врагам в области Евы, лесной боец цел', () => {
    const after = battle(buildState({ tokenSpent: false }));

    expect(after.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(9);
    expect(fighterOf(after, '1', 'delta').currentHp).toBe(3);
    // Гамма в лесу — вне области Евы
    expect(fighterOf(after, '1', 'gamma').currentHp).toBe(4);
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['eva_04']);
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['skipped', 'applied']);
  });

  it('жетон потрачен: 2 урона вместо 1, ступени не складываются в 3', () => {
    const after = battle(buildState({ tokenSpent: true }));

    expect(after.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
    expect(fighterOf(after, '1', 'delta').currentHp).toBe(2);
    expect(fighterOf(after, '1', 'gamma').currentHp).toBe(4);
    // сильная ступень сработала, слабая — нет: суммарно 2, а не 3
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['applied', 'skipped']);
  });

  it('после возврата «Девять жизней» жетон уже потрачен — карта бьёт на 2', () => {
    const state = buildState({ withSkill: true, tokenSpent: false });

    // Ева погибает вне боя: смерть откладывает окно возврата до конца действия
    SET_HEALTH(state, { fighterId: 'eva', delta: -20, playerId: '1' });
    promotePendingTargeting(state);
    expect(state.targeting?.source).toBe('eva_skill');
    expect(tokenState(state)).toBe('active');

    // возврат с 9 жизнями тратит единственный жетон
    const revived = runAction(state, { type: 'PICK', kind: 'cell', id: '9', playerId: '0' });
    expect(tokenState(revived)).toBe('inactive');
    expect(fighterOf(revived, '0', 'eva').currentHp).toBe(9);

    const after = battle(revived);

    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
    expect(fighterOf(after, '1', 'delta').currentHp).toBe(2);
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['applied', 'skipped']);
  });

  it('врагов в области Евы нет: карта бьёт только саму цель боя', () => {
    const state = buildState({ tokenSpent: true });
    // Ева уходит на воду (10), Бета стоит на 9, Гамма — на 8, Дельта — на 12: все в других землях
    fighterOf(state, '0', 'eva').currentPosition = 10;
    fighterOf(state, '1', 'beta').currentPosition = 9;
    fighterOf(state, '1', 'gamma').currentPosition = 8;

    const after = battle(state);

    // бой идёт как обычно, а «в области» — это вода под Евой, где врагов нет
    expect(after.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(10);
    expect(fighterOf(after, '1', 'delta').currentHp).toBe(4);
    expect(fighterOf(after, '1', 'gamma').currentHp).toBe(4);
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['skipped', 'skipped']);
  });
});
