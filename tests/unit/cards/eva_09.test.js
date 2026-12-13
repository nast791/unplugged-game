/**
 * Карта eva_09 «Пирожочек с начинкой» — гибрид 4/2.
 * ПОСЛЕ БИТВЫ: если вы победили или цель под Ослеплением, посмотрите руку оппонента и выберите 1 карту —
 * он сбрасывает её, а вы берёте 1 карту.
 * Проверяем: победу, проигрыш с Ослеплением и без него, полную руку и пустую.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_09');

/** Линия 8—9—10: Ева на 9, Бета на 8 — бьёт вплотную. */
const lineMap = {
  id: 'eva-line',
  name: 'Eva line',
  nodes: [
    { id: 8, terrain: 'desert' },
    { id: 9, terrain: 'desert' },
    { id: 10, terrain: 'water' },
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

const slot = (id, name, order, fighters, hand = [], deck = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(deck),
  hand: zone(hand),
  discard: zone([]),
  fighters,
});

/** Карта в руке Беты: `beta_def` — защита, `beta_spare` — просто карта. */
const betaCard = (id, type, value) => ({
  id,
  instanceId: `${id}_1`,
  type,
  value,
  bonus: 1,
  fighter: 'beta',
});

/**
 * Ева держит «Пирожочек с начинкой» и бьёт Бету. В руке Беты — `betaHand`, в колоде Евы — одна карта
 * на добор после выбора.
 */
const buildState = ({ betaHand = [], blinded = false, betaDefense = false } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_09_1' }],
        [{ id: 'eva_draw', instanceId: 'eva_draw_1', type: 'attack', value: 5, bonus: 1 }],
      ),
      slot(
        '1',
        'Бета',
        2,
        [unit('beta', 8, 13)],
        betaDefense ? [betaCard('beta_def', 'defense', 6), ...betaHand] : betaHand,
      ),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'eva_09_1', playerId: '0' });

const passDefense = state => runAction(state, { type: 'UI_OK', playerId: '1' });

const defendWith = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'beta_def_1', playerId: '1' });

const chooseOption = (state, optionId) =>
  runAction(state, { type: 'PICK', kind: 'option', id: optionId, playerId: '0' });

const confirm = state => runAction(state, { type: 'UI_OK', playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_09 «Пирожочек с начинкой»', () => {
  it('описана окном по чужой руке: выбор карты и добор', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['afterCombat', 'picked']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'hybrid',
      value: 4,
      bonus: 2,
      quantity: 2,
      fighter: 'eva',
    });
    // «победили или цель под Ослеплением»
    expect(card.rules[0].any).toEqual([
      [{ fact: 'COMBAT', params: { winner: 'self' } }],
      [
        { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
        { fact: 'FIGHTERS', params: { fighterIds: '$foe', status: 'blinded' }, min: 1 },
      ],
    ]);
    // выбор — из настоящих карт руки оппонента
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_TARGETING',
      op: 'open',
      kind: 'options',
      candidates: '$hand',
      count: 1,
      required: true,
    });
    expect(card.rules[1].then).toEqual([
      { action: 'SET_CARDS', of: '$enemy', op: 'discard', cardIds: '$choice' },
      { action: 'SET_CARDS', op: 'draw', count: 1 },
    ]);
  });

  it('Ева победила: выбирает карту из руки Беты, та сбрасывает её, Ева берёт карту', () => {
    const state = buildState({
      betaHand: [betaCard('beta_def', 'defense', 3), betaCard('beta_spare', 'attack', 4)],
    });

    const afterBattle = passDefense(play(state));

    expect(afterBattle.lastCombat.winner).toBe('attacker');
    expect(fighterOf(afterBattle, '1', 'beta').currentHp).toBe(9);
    expect(afterBattle.targeting).toMatchObject({
      kind: 'options',
      required: true,
      playerId: '0',
    });
    expect(afterBattle.targeting.candidates.map(entry => entry.optionId)).toEqual([
      'beta_def_1',
      'beta_spare_1',
    ]);
    // у Беты две карты — выбор обязателен, кнопка «Закончить эффект» без выбора не закрывает окно
    expect(() => confirm(afterBattle)).toThrow(/обязательное свойство карты/);

    const picked = confirm(chooseOption(afterBattle, 'beta_spare_1'));

    expect(hand(player(picked, '1')).map(entry => entry.id)).toEqual(['beta_def']);
    expect(discard(player(picked, '1')).map(entry => entry.id)).toEqual(['beta_spare']);
    // добор Евы: в колоде была одна карта
    expect(hand(player(picked, '0')).map(entry => entry.id)).toEqual(['eva_draw']);
    expect(picked.targeting).toBeFalsy();
    expect(picked.lastCombat.attackValue).toBe(4);
    expect(picked.lastCombat.combatDamage).toBe(4);
    expect(discard(player(picked, '0')).map(entry => entry.id)).toEqual(['eva_09']);
  });

  it('Ева проиграла, цель не ослеплена: свойства нет', () => {
    const state = buildState({
      betaHand: [betaCard('beta_spare', 'attack', 4)],
      betaDefense: true,
    });

    const after = defendWith(play(state));

    expect(after.lastCombat.winner).toBe('defender');
    expect(after.lastCombat.combatDamage).toBe(0);
    // в руке Беты осталась одна карта, но ни победы, ни Ослепления нет — окно не открывается
    expect(hand(player(after, '1'))).toHaveLength(1);
    expect(after.targeting).toBeFalsy();
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(13);
  });

  it('Ева проиграла, но цель ослеплена: окно всё равно открывается', () => {
    const state = buildState({
      betaHand: [betaCard('beta_spare', 'attack', 4)],
      betaDefense: true,
    });
    fighterOf(state, '1', 'beta').statuses = {
      blinded: { until: 'sourceTurnEnd', by: '0', atTurn: 1 },
    };

    const after = defendWith(play(state));

    // Ослепление съедает 1 у защиты: 6 − 1 = 5, атака 4 — защита победила
    expect(after.lastCombat.winner).toBe('defender');
    expect(after.lastCombat.defenseValue).toBe(5);
    expect(after.targeting).toMatchObject({ kind: 'options', required: true });
    expect(after.targeting.candidates.map(entry => entry.optionId)).toEqual(['beta_spare_1']);
  });

  it('рука оппонента пуста: окно нечего открывать даже после победы', () => {
    const after = passDefense(play(buildState({ betaHand: [] })));

    expect(after.lastCombat.winner).toBe('attacker');
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(9);
    expect(hand(player(after, '1'))).toHaveLength(0);
    expect(after.targeting).toBeFalsy();
    // окна не было: итог боя ждёт только «Закрыть», и после неё действие списывается
    expect(after.awaitingBattleClose).toBeTruthy();
    const closed = runAction(after, { type: 'UI_CLOSE_BATTLE', playerId: '0' });
    expect(discard(player(closed, '0')).map(entry => entry.id)).toEqual(['eva_09']);
    expect(closed.turn.actionsLeft).toBe(1);
  });
});
