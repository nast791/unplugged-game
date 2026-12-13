import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

/**
 * «Тайна канопы» (anubis_08) — гибрид 3, привязан к Анубису.
 * ПОСЛЕ БИТВЫ: раскрывается верхняя карта своей колоды; Анубис может нанести урон любому бойцу
 * противника в своей области, равный бонусу раскрытой карты (урон необязательный — окно выбора);
 * затем раскрытая карта уходит под низ колоды.
 * Тест проверяет: урон равен бонусу раскрытой карты, отказ от урона не отменяет возврат карты под низ,
 * пустую колоду (раскрывать нечего) и отсутствие целей в области (окна нет).
 */

const card = anubisCards.find(entry => entry.id === 'anubis_08');

/** Линия 1—2—3—4: 1—2 пустыня, 3—4 лёд. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'desert' },
    { id: 2, neighbors: [1, 3], terrain: 'desert' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'ice' },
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

const slot = (id, name, order, fighters, handCards = [], extra = {}) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(extra.deck ?? []),
  hand: zone(handCards),
  discard: zone(extra.discard ?? []),
  fighters,
});

/** Колода Анубиса: верх — последняя карта массива, у неё бонус 2. */
const twoCardDeck = [
  { id: 'deck_low', title: 'Low', type: 'effect', value: 0, bonus: 1 },
  { id: 'deck_top', title: 'Top', type: 'effect', value: 0, bonus: 2 },
];

/** Анубис на 2 (пустыня) с «Тайной канопы», Бета на `foeCell` (1 — песок в области, 3 — лёд вне её). */
const buildState = ({ foeCell = 1, deck = twoCardDeck } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, 15, { attackRange: 2 })],
        [{ ...card, instanceId: 'anubis_08_1' }],
        { deck },
      ),
      slot('1', 'Бета', 2, [unit('beta', foeCell, 13)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Анубис бьёт «Тайной канопы»; Бета защиты не выкладывает. */
const attack = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'anubis_08_1',
    playerId: '0',
  });
  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

const deckIds = state => (player(state, '0').deck.cards ?? []).map(entry => entry.id);

describe('карта anubis_08 «Тайна канопы»', () => {
  it('описана правилами: раскрытие, необязательный урон по бонусу и возврат под низ', () => {
    expect(card).toMatchObject({
      id: 'anubis_08',
      type: 'hybrid',
      value: 3,
      bonus: 3,
      quantity: 3,
      fighter: 'anubis',
    });
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'afterCombat',
      'afterCombat',
      'picked',
      'afterCombat',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    expect(card.rules[0].then).toEqual([
      { action: 'SET_REVEAL', op: 'open', of: 'self', count: 1 },
    ]);
    // урон необязательный: автовыбора нет даже при единственной цели
    expect(card.rules[1].then[0]).toMatchObject({
      action: 'SET_TARGETING',
      op: 'open',
      kind: 'fighters',
      candidates: '$targets',
      count: 1,
      required: false,
    });
    expect(card.rules[2].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$picked', damage: '$bonus' },
    ]);
    expect(card.rules[3].then).toEqual([{ action: 'SET_REVEAL', op: 'bottom', of: 'self' }]);
  });

  it('урон равен бонусу раскрытой карты: верх колоды — 2, Бета теряет 3 и 2', () => {
    const opened = attack(buildState());

    // 13 − 3 боем = 10; карта ещё ничего не нанесла
    expect(fighterOf(opened, '1', 'beta').currentHp).toBe(10);
    expect(opened.reveal?.[0]?.cards?.map(entry => entry.cardId)).toEqual(['deck_top']);
    expect(opened.targeting).toMatchObject({ kind: 'fighters', count: 1, required: false });
    expect(opened.targeting.candidates.map(entry => String(entry.fighterId))).toEqual(['beta']);
    expect(String(opened.targeting.candidates[0].position)).toBe('1');
    // раскрытие ещё открыто: под низ карта уходит после решения по урону
    expect(opened.reveal?.[0]?.cards).toHaveLength(1);

    const hit = runAction(opened, { type: 'PICK', kind: 'fighter', id: 'beta', playerId: '0' });

    // 10 − 2 бонуса раскрытой карты
    expect(fighterOf(hit, '1', 'beta').currentHp).toBe(8);
    expect(hit.reveal ?? null).toBeNull();
    expect(deckIds(hit)).toEqual(['deck_top', 'deck_low']);
  });

  it('от урона можно отказаться — раскрытая карта всё равно уходит под низ колоды', () => {
    const opened = attack(buildState());
    const declined = runAction(opened, { type: 'UI_OK', playerId: '0' });

    expect(fighterOf(declined, '1', 'beta').currentHp).toBe(10);
    expect(declined.targeting ?? null).toBeNull();
    expect(declined.reveal ?? null).toBeNull();
    expect(deckIds(declined)).toEqual(['deck_top', 'deck_low']);
  });

  it('пустая колода: раскрывать нечего, урона по бонусу нет', () => {
    const after = attack(buildState({ deck: [] }));

    expect(after.reveal ?? null).toBeNull();
    expect(after.targeting ?? null).toBeNull();
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(10);
  });

  it('в области Анубиса целей нет — окна урона нет, но карта под низ возвращается', () => {
    // Бета на льду: область Анубиса — пустыня
    const after = attack(buildState({ foeCell: 3 }));

    expect(after.reveal ?? null).toBeNull();
    expect(after.targeting ?? null).toBeNull();
    // канопу никто не ранил, ушёл только урон самой карты
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(10);
    expect(deckIds(after)).toEqual(['deck_top', 'deck_low']);
  });
});
