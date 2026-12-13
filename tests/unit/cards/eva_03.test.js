/**
 * Карта eva_03 «Шерсть в твоём стакане» — атака 4/1.
 * ПОСЛЕ БИТВЫ: Ослепление бойца противника из этой битвы до конца следующего хода Евы; если это было
 * первое действие Евы в этом ходу, оппонент также сбрасывает 1 случайную карту из руки.
 * Проверяем: первое и второе действие хода, пустую руку и смерть бойца противника в битве.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_03');

/** Линия 8—9—10—11—12: 8 и 9 — пустыня (область Евы), дальше вода, лес и снова пустыня. */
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

/** Две карты в руке Беты: по одной из них пройдёт случайный сброс. */
const betaHand = () => [
  {
    id: 'beta_def',
    instanceId: 'beta_def_1',
    type: 'defense',
    value: 3,
    bonus: 1,
    fighter: 'beta',
  },
  {
    id: 'beta_spare',
    instanceId: 'beta_spare_1',
    type: 'attack',
    value: 4,
    bonus: 1,
    fighter: 'beta',
  },
];

/**
 * Ева держит «Шерсть в твоём стакане» и бьёт Бету вплотную.
 * `actionsLeft: 1` — карта играется вторым действием хода («первое действие» уже прошло).
 */
const buildState = ({ betaHp = 13, betaCards = 2, actionsLeft = 2 } = {}) => {
  const cards = betaCards === 2 ? betaHand() : betaCards === 1 ? betaHand().slice(0, 1) : [];

  return createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_03_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 8, betaHp)], cards),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft },
    _enteredHooks: { gameStart: true, turn: true },
  });
};

const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'eva_03_1',
    playerId: '0',
  });

  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

/** Шаги очереди боя, которые принадлежат этой карте в моменте «после битвы». */
const afterCombatSteps = state =>
  (state.lastCombat?.effects ?? []).filter(
    entry => entry.cardId === 'eva_03_1' && entry.moment === 'afterCombat',
  );

describe('карта eva_03 «Шерсть в твоём стакане»', () => {
  it('описана двумя свойствами «после битвы»', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['afterCombat', 'afterCombat']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'attack',
      value: 4,
      bonus: 1,
      quantity: 3,
      fighter: 'eva',
    });
    // Ослепление на цель боя, а не на кого-то ещё
    expect(card.rules[0].when[0]).toMatchObject({
      fact: 'COMBAT',
      params: { select: 'opponent' },
      var: 'foe',
    });
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_STATUS',
      fighterIds: '$foe',
      status: 'blinded',
      value: true,
      until: 'sourceTurnEnd',
    });
    // сброс — только в первое действие хода и только из руки оппонента
    expect(card.rules[1].when).toEqual([
      { fact: 'AP', params: { action: 1 } },
      { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
      { fact: 'CARDS', params: { of: '$enemy', zone: 'hand' }, min: 1 },
    ]);
    expect(card.rules[1].then[0]).toMatchObject({
      action: 'SET_CARDS',
      of: '$enemy',
      op: 'discard',
      from: 'hand',
      random: true,
      count: 1,
    });
  });

  it('первым действием: Ослепление цели и сброс одной случайной карты из руки', () => {
    const after = battle(buildState({ actionsLeft: 2 }));

    // карта играется первым действием — номер берётся из маркера действия
    expect(after.lastCombat.attackValue).toBe(4);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(9);
    expect(fighterOf(after, '1', 'beta').statuses.blinded).toMatchObject({
      until: 'sourceTurnEnd',
      by: '0',
      atTurn: 1,
    });
    // из двух карт руки одна ушла в сброс, вторая осталась
    expect(hand(player(after, '1'))).toHaveLength(1);
    expect(discard(player(after, '1'))).toHaveLength(1);
    expect(['beta_def', 'beta_spare']).toContain(discard(player(after, '1'))[0].id);
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['eva_03']);
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['applied', 'applied']);
  });

  it('вторым действием хода: Ослепление есть, случайного сброса нет', () => {
    // остаток 1 — карта идёт вторым действием, «первого действия» уже нет
    const after = battle(buildState({ actionsLeft: 1 }));

    expect(fighterOf(after, '1', 'beta').statuses.blinded.until).toBe('sourceTurnEnd');
    expect(hand(player(after, '1'))).toHaveLength(2);
    expect(discard(player(after, '1'))).toHaveLength(0);
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['applied', 'skipped']);
  });

  it('первым действием, но рука оппонента пуста: Ослепление ложится, сбрасывать нечего', () => {
    const after = battle(buildState({ actionsLeft: 2, betaCards: 0 }));

    expect(fighterOf(after, '1', 'beta').statuses.blinded.until).toBe('sourceTurnEnd');
    expect(hand(player(after, '1'))).toHaveLength(0);
    expect(discard(player(after, '1'))).toHaveLength(0);
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['applied', 'skipped']);
  });

  it('боец противника погиб в битве: слепить некого, свойство не срабатывает', () => {
    const after = battle(buildState({ betaHp: 4, betaCards: 0, actionsLeft: 2 }));

    // урон 4 убил Бету: она ушла в lost, а Ослепление накладывать не на кого
    expect(player(after, '1').fighters).toHaveLength(0);
    expect(player(after, '1').lost.map(entry => entry.id)).toContain('beta');
    expect(afterCombatSteps(after).map(entry => entry.status)).toEqual(['skipped', 'skipped']);
    // Бета — единственный герой, поэтому партия объявлена завершённой
    expect(after.hook).toBe('gameEnd');
  });
});
