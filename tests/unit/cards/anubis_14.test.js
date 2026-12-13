import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction, runUi } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

/**
 * «Амат разрывает» (anubis_14) — атака 5, привязана к Амат.
 * ВО ВРЕМЯ БИТВЫ защищающийся сбрасывает выложенную карту и защищается другой картой защиты или
 * гибридом; если такой карты нет — защита 0. Всё делает сам экшен `SET_COMBAT { op: 'replaceDefense' }`:
 * старая карта уходит в сброс, бой возвращается на шаг защиты.
 * Тест проверяет замену защиты, принудительный выбор после паса, гибрид как замену и защиту 0,
 * когда меняться нечем.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_14');

/** Линия 1—2—3—4: весь лёд. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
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

const slot = (id, name, order, fighters, handCards = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(handCards),
  discard: zone([]),
  fighters,
});

/** Карта Беты: защита или гибрид — обе годятся в защиту. */
const betaCard = (id, type, value, bonus = 1) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type,
  value,
  bonus,
  fighter: 'beta',
});

/** Амат на 2 бьёт Бету на 3 «Амат разрывает»; Анубис стоит на 4. */
const buildState = ({ foeHand = [] } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [
          unit('anubis', 4, 15, { attackRange: 2 }),
          unit('amat', 2, 8, { type: 'assistant', group: 'amat' }),
        ],
        [{ ...card, instanceId: 'anubis_14_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)], foeHand),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Амат объявляет атаку «Амат разрывает». */
const attack = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'anubis_14_1', playerId: '0' });

const defendWith = (state, cardId) =>
  runAction(state, { type: 'PICK', kind: 'card', id: cardId, playerId: '1' });

const passDefense = state => runAction(state, { type: 'UI_OK', playerId: '1' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

const ids = (list, key = 'id') => list.map(entry => entry[key]);

describe('карта anubis_14 «Амат разрывает»', () => {
  it('описана одним правилом: замена защиты целиком на экшене', () => {
    expect(card).toMatchObject({
      id: 'anubis_14',
      type: 'attack',
      value: 5,
      bonus: 2,
      quantity: 1,
      fighter: 'amat',
    });
    expect(card.rules).toHaveLength(1);
    expect(card.rules[0].moment).toBe('duringCombat');
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    // свойство говорит про защищающегося, поэтому работает только когда бьёт зверь
    expect(card.rules[0].when ?? null).toBeNull();
    expect(card.rules[0].then).toEqual([{ action: 'SET_COMBAT', op: 'replaceDefense' }]);
    // текст прямо говорит, что замена обязательна, если карта есть
    expect(card.text).toContain('обязан');
  });

  it('защитник сбрасывает выложенную карту и защищается другой', () => {
    const state = buildState({
      foeHand: [betaCard('bdef', 'defense', 3), betaCard('bdef2', 'defense', 2)],
    });
    const opened = attack(state);
    const replaced = defendWith(opened, 'bdef_1');

    // замена: старая защита в сбросе, бой снова ждёт защиту и пасовать нельзя
    expect(replaced.combat).toMatchObject({ stage: 'defense', defenseRequired: true });
    expect(ids(discard(player(replaced, '1')))).toEqual(['bdef']);
    expect(ids(hand(player(replaced, '1')))).toEqual(['bdef2']);
    expect(runUi(replaced, '1').controls.ok.enabled).toBe(false);

    const after = defendWith(replaced, 'bdef2_1');

    expect(after.combat ?? null).toBeNull();
    expect(after.lastCombat.attackValue).toBe(5);
    expect(after.lastCombat.defenseValue).toBe(2);
    expect(after.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(10);
    expect(ids(discard(player(after, '1'))).sort()).toEqual(['bdef', 'bdef2']);
    // замена отработала один раз и записана как сработавшая, а не «не сработало»
    expect(after.lastCombat.effects.filter(step => step.side === 'attacker')).toEqual([
      expect.objectContaining({ status: 'applied' }),
    ]);
  });

  it('меняться нечем — защита 0 и полный урон', () => {
    const state = buildState({ foeHand: [betaCard('bdef', 'defense', 3)] });
    const after = defendWith(attack(state), 'bdef_1');

    expect(after.combat ?? null).toBeNull();
    expect(after.lastCombat.defenseValue).toBe(0);
    expect(after.lastCombat.combatDamage).toBe(5);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
    expect(ids(discard(player(after, '1')))).toEqual(['bdef']);
  });

  it('пас не спасает: с картой в руке защитник обязан выложить другую', () => {
    const state = buildState({ foeHand: [betaCard('bdef', 'defense', 3)] });
    const forced = passDefense(attack(state));

    // пас обнулил защиту, но замена возвращает бой на шаг защиты
    expect(forced.combat).toMatchObject({ stage: 'defense', defenseRequired: true });
    expect(forced.combat.defenseValue ?? 0).toBe(0);
    expect(runUi(forced, '1').controls.ok.enabled).toBe(false);

    const after = defendWith(forced, 'bdef_1');

    expect(after.lastCombat.defenseValue).toBe(3);
    expect(after.lastCombat.combatDamage).toBe(2);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(11);
  });

  it('гибрид годится в замену наравне с защитой', () => {
    const state = buildState({
      foeHand: [betaCard('bdef', 'defense', 3), betaCard('bhyb', 'hybrid', 2)],
    });
    const replaced = defendWith(attack(state), 'bdef_1');

    expect(replaced.combat).toMatchObject({ stage: 'defense', defenseRequired: true });

    const after = defendWith(replaced, 'bhyb_1');

    expect(after.lastCombat.defenseValue).toBe(2);
    expect(after.lastCombat.combatDamage).toBe(3);
    expect(ids(discard(player(after, '1'))).sort()).toEqual(['bdef', 'bhyb']);
  });
});
