import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import dorothyCards from '../../../server/content/heroes/dorothy/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

const card = dorothyCards.find(entry => entry.id === 'dorothy_08');

/** Линия 1—2—3—4—5: Дороти на 2, цель — на 3 (единственная соседняя клетка). */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3, 5], terrain: 'ice' },
    { id: 5, neighbors: [4], terrain: 'ice' },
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

/** Защита, которая бьёт атаку 3 и отбирает победу у Дороти. */
const defenseCard = {
  id: 'bdef',
  title: 'Оборона',
  type: 'defense',
  value: 4,
  bonus: 1,
  quantity: 1,
  rules: [],
};

/**
 * Дороти против Беты; `target` — герой противника или его помощник на соседней клетке.
 * `defense` — защитник отвечает картой (иначе пасует и проигрывает бой).
 */
const buildState = ({ assistant = false, assistantHp = 2, defense = false } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot('0', 'Дороти', 1, [unit('dorothy', 2, 12)], [{ ...card, instanceId: 'dorothy_08_1' }]),
      slot(
        '1',
        'Бета',
        2,
        assistant
          ? [
              unit('harpies_1', 3, assistantHp, { type: 'assistant', group: 'harpies' }),
              unit('beta', 4, 13),
            ]
          : [unit('beta', 3, 13)],
        defense ? [{ ...defenseCard, instanceId: 'bdef_1' }] : [],
      ),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Дороти бьёт «Слепая ярость»; цель одна, поэтому окна выбора бойца нет, защитник пасует. */
const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'dorothy_08_1',
    playerId: '0',
  });
  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

/** То же, но защитник отвечает картой «Оборона» (4 против атаки 3). */
const battleLost = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'dorothy_08_1',
    playerId: '0',
  });
  const defended = runAction(opened, {
    type: 'PICK',
    kind: 'card',
    id: 'bdef_1',
    playerId: '1',
  });
  // выбор защиты сразу считает бой: подтверждения вторым шагом нет
  return defended;
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта dorothy_08 «Слепая ярость»', () => {
  it('описана правилами, моменты — из списка', () => {
    expect(card.rules).toHaveLength(3);
    for (const rule of card.rules) {
      expect(rule.moment).toBe('afterCombat');
      expect(isMoment(rule.moment)).toBe(true);
    }
    expect(card.hook).toBeUndefined();
    expect(card).toMatchObject({ type: 'attack', value: 3, bonus: 2, fighter: 'dorothy' });
    expect(card.rules[1].when[0]).toMatchObject({
      fact: 'COMBAT',
      params: { select: 'opponent', type: 'assistant' },
    });
    // надбавка за победу — отдельное правило с исходом боя в условии
    expect(card.rules[2].when).toContainEqual({
      fact: 'COMBAT',
      params: { winner: 'self' },
    });
    expect(card.rules[2].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$foe', delta: -4 },
    ]);
  });

  it('бой против героя: победа добавляет 4 урона сверх 2 — всего 6', () => {
    const after = battle(buildState());

    // бой: 13 − 3 = 10, затем свои 2 и надбавка за победу ещё 4
    expect(after.lastCombat.winner).toBe('attacker');
    expect(after.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(4);
  });

  it('проигранный бой: 2 урона остаются, надбавки за победу нет', () => {
    const after = battleLost(buildState({ defense: true }));

    // защита 4 против атаки 3: победил защитник, бета получает только 2 от свойства
    expect(after.lastCombat.winner).toBe('defender');
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(11);
  });

  it('бой против помощника: 2 урона ему и 2 урона его герою', () => {
    const after = battle(buildState({ assistant: true, assistantHp: 5 }));

    // помощник: 5 − 3 (бой) − 2 (свойство) = 0, он гибнет; надбавка за победу добивать некого,
    // а герой получает 2
    expect(fighterOf(after, '1', 'harpies_1')).toBeUndefined();
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(11);
  });

  it('у каждого свойства в ленте свой урон: 2 бойцу, 2 его герою и 4 за победу', () => {
    const after = battle(buildState({ assistant: true, assistantHp: 9 }));

    // окно битвы показывает урон свойства рядом с самим свойством, а не только сумму
    expect(after.lastCombat.effects.map(step => step.damage)).toEqual([2, 2, 4]);
  });

  it('помощник погиб уже в бою — тип берётся из записи боя, герой всё равно получает 2', () => {
    const after = battle(buildState({ assistant: true, assistantHp: 2 }));

    expect(fighterOf(after, '1', 'harpies_1')).toBeUndefined();
    expect(after.lastCombat.targetType).toBe('assistant');
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(11);
  });
});
