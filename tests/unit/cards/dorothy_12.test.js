/**
 * «Ловкость рук» (dorothy_12) — своя копия «Обманного маневра» (m04728): гибрид 3/1, который ломает
 * текст чужой карты в этой битве. МГНОВЕННО: свойства карты оппонента в бою не действуют
 * (`SET_COMBAT { op: 'cancelEffects', side: 'opponent' }`).
 * Тест проверяет: правило одно и момент из списка; в защиту карта отменяет и бонус атаки «во время боя»,
 * и урон «после боя» (числа самих карт при этом не меняются); в атаку она отменяет свойства карты
 * защиты; если у карты противника свойств нет, отменять нечего — шаг помечается `skipped`, а карта
 * продолжает работать своей защитой.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import dorothyCards from '../../../server/content/heroes/dorothy/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

const card = dorothyCards.find(entry => entry.id === 'dorothy_12');

/** Линия 1—2—3: Дороти на 2, Бета на 3 (соседняя). */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2], terrain: 'ice' },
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
  lost: [],
});

/** Атака Беты: +3 к числу боя «во время боя» и 2 урона Дороти «после боя». */
const betaAttackRules = [
  {
    moment: 'duringCombat',
    text: 'Значение карты +3.',
    then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 3 }],
  },
  {
    moment: 'afterCombat',
    text: 'Нанесите 2 урона Дороти.',
    then: [{ action: 'SET_HEALTH', fighterIds: ['dorothy'], delta: -2 }],
  },
];

const attackCard = (rules = betaAttackRules) => ({
  id: 'beta_atk',
  instanceId: 'beta_atk_1',
  title: 'Наскок',
  type: 'attack',
  value: 4,
  bonus: 1,
  fighter: 'beta',
  rules,
});

/** Бета бьёт Дороти; у Дороти в руке «Ловкость рук» — она защищается ею. */
const buildDefenseState = ({ rules = betaAttackRules } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot('0', 'Дороти', 1, [unit('dorothy', 2, 12)], [
        { ...card, instanceId: 'dorothy_12_1' },
      ]),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)], [attackCard(rules)]),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Бета бьёт, Дороти отвечает «Ловкостью рук». */
const defend = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'beta_atk_1',
    playerId: '1',
  });
  return runAction(opened, {
    type: 'PICK',
    kind: 'card',
    id: 'dorothy_12_1',
    playerId: '0',
  });
};

/** То же, но Дороти пасует: нужен как контроль «что было бы без отмены». */
const passDefense = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'beta_atk_1',
    playerId: '1',
  });
  return runAction(opened, { type: 'UI_OK', playerId: '0' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта dorothy_12 «Ловкость рук»', () => {
  it('описана правилами, момент — из списка', () => {
    expect(card.rules).toHaveLength(1);
    expect(card.rules[0].moment).toBe('immediately');
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    // гибрид: бьёт и защищается, числа — свои (у общей карты было 2, у копии 3)
    expect(card).toMatchObject({ type: 'hybrid', value: 3, bonus: 1, quantity: 2, fighter: 'any' });
    expect(card.rules[0].when).toEqual([
      { fact: 'COMBAT', params: { effects: 'opponent' }, min: 1 },
    ]);
    expect(card.rules[0].then).toEqual([
      { action: 'SET_COMBAT', op: 'cancelEffects', side: 'opponent' },
    ]);
  });

  it('в защиту отменяет и «во время боя», и «после боя» карты атакующего', () => {
    const after = defend(buildDefenseState());

    // числа карт отмена не меняет: атака 4, своя защита 3 — урон 1
    expect(after.lastCombat.attackValue).toBe(4);
    expect(after.lastCombat.defenseValue).toBe(3);
    expect(after.lastCombat.combatDamage).toBe(1);
    expect(after.lastCombat.winner).toBe('attacker');
    // +3 к атаке и 2 урона после боя не сработали
    expect(fighterOf(after, '0', 'dorothy').currentHp).toBe(11);
    expect(after.lastCombat.effects.map(entry => entry.status)).toEqual([
      'applied',
      'cancelled',
      'cancelled',
    ]);

    // контроль: без «Ловкости рук» атака 4 + 3, а после боя ещё 2 урона
    const plain = passDefense(buildDefenseState());

    expect(plain.lastCombat.attackValue).toBe(7);
    expect(plain.lastCombat.combatDamage).toBe(7);
    expect(fighterOf(plain, '0', 'dorothy').currentHp).toBe(3);
  });

  it('в атаку отменяет свойства карты защиты противника', () => {
    // защита 2 с бонусом +2 «во время боя»: без отмены она стала бы 4 и погасила атаку 3
    const state = createState({
      phase: PHASES.turn,
      map: lineMap,
      players: [
        slot('0', 'Дороти', 1, [unit('dorothy', 2, 12)], [
          { ...card, instanceId: 'dorothy_12_1' },
        ]),
        slot('1', 'Бета', 2, [unit('beta', 3, 13)], [
          {
            id: 'bdef',
            instanceId: 'bdef_1',
            title: 'Оборона',
            type: 'defense',
            value: 2,
            bonus: 1,
            rules: [
              {
                moment: 'duringCombat',
                text: 'Значение карты +2.',
                then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
              },
            ],
          },
        ]),
      ],
      turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
      _enteredHooks: { gameStart: true, turn: true },
    });

    const opened = runAction(state, {
      type: 'PICK',
      kind: 'card',
      id: 'dorothy_12_1',
      playerId: '0',
    });
    const after = runAction(opened, {
      type: 'PICK',
      kind: 'card',
      id: 'bdef_1',
      playerId: '1',
    });

    expect(after.lastCombat.attackValue).toBe(3);
    expect(after.lastCombat.defenseValue).toBe(2);
    expect(after.lastCombat.combatDamage).toBe(1);
    expect(after.lastCombat.winner).toBe('attacker');
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(12);
    // отмена идёт из «немедленно», поэтому свойство защиты «во время боя» уже отменено
    expect(after.lastCombat.effects).toMatchObject([
      { side: 'attacker', status: 'applied' },
      { side: 'defender', status: 'cancelled' },
    ]);
  });

  it('у карты противника нет свойств — отменять нечего, шаг «не сработал»', () => {
    const after = defend(buildDefenseState({ rules: [] }));

    // карта остаётся картой защиты: 3 против атаки 4 — 1 урон
    expect(after.lastCombat.attackValue).toBe(4);
    expect(after.lastCombat.defenseValue).toBe(3);
    expect(after.lastCombat.combatDamage).toBe(1);
    expect(fighterOf(after, '0', 'dorothy').currentHp).toBe(11);
    // отменять было нечего: шаг помечен skipped, а не applied
    expect(after.lastCombat.effects.map(entry => entry.status)).toEqual(['skipped']);
  });
});
