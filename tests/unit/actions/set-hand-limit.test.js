import { describe, expect, it } from 'vitest';
import { SET_HAND_LIMIT } from '#shared/actions/handLimit.js';
import { handLimitFor } from '#shared/helpers/turn.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * SET_HAND_LIMIT — лимит руки другому игроку. Так описана «Вечная мерзлота» Снежной королевы: пока в её
 * сбросе пять карт с осколком, её враги держат пять карт, а с четырьмя — лимит возвращается к базовому
 * лимиту героя.
 * Союзники и сама королева лимит не теряют, поэтому область по умолчанию — именно враги.
 */
describe('SET_HAND_LIMIT', () => {
  /** Стол в командах: 0 и 2 — красные, 1 — синий. */
  const teamState = () => {
    const state = createState();
    state.players[0].team = 'red';
    state.players[1].team = 'blue';
    state.players.push({ ...structuredClone(state.players[0]), id: '2', name: 'Gamma', team: 'red' });
    return state;
  };

  it('по умолчанию опускает лимит врагам и не трогает союзников', () => {
    const state = teamState();

    SET_HAND_LIMIT(state, { playerId: '0', value: 5 });

    expect(handLimitFor(state, '1')).toBe(5);
    expect(handLimitFor(state, '2')).toBe(player(state, '2').limitHand);
    expect(handLimitFor(state, '0')).toBe(player(state, '0').limitHand);
  });

  it('`of: self` меняет лимит только владельцу правила', () => {
    const state = teamState();

    SET_HAND_LIMIT(state, { playerId: '0', of: 'self', value: 4 });

    expect(handLimitFor(state, '0')).toBe(4);
    expect(handLimitFor(state, '1')).toBe(player(state, '1').limitHand);
  });

  it('`of: all` и явный id игрока', () => {
    const all = teamState();
    SET_HAND_LIMIT(all, { playerId: '0', of: 'all', value: 3 });
    expect(handLimitFor(all, '0')).toBe(3);
    expect(handLimitFor(all, '1')).toBe(3);
    expect(handLimitFor(all, '2')).toBe(3);

    const one = teamState();
    SET_HAND_LIMIT(one, { playerId: '0', of: '1', value: 2 });
    expect(handLimitFor(one, '1')).toBe(2);
    expect(handLimitFor(one, '2')).toBe(player(one, '2').limitHand);
  });

  it('`value: null` возвращает базовый лимит героя', () => {
    const state = teamState();
    SET_HAND_LIMIT(state, { playerId: '0', value: 5 });
    expect(handLimitFor(state, '1')).toBe(5);

    SET_HAND_LIMIT(state, { playerId: '0', value: null });

    expect(handLimitFor(state, '1')).toBe(player(state, '1').limitHand);
    expect(state.players[1].handLimit).toBeUndefined();
  });

  it('базовый лимит — limitHand героя, а не общее число партии', () => {
    const state = createState();
    player(state, '0').limitHand = 5;

    expect(handLimitFor(state, '0')).toBe(5);

    SET_HAND_LIMIT(state, { playerId: '0', of: 'self', value: 4 });
    expect(handLimitFor(state, '0')).toBe(4);

    SET_HAND_LIMIT(state, { playerId: '0', of: 'self', value: null });
    expect(handLimitFor(state, '0')).toBe(5);
  });

  it('отклоняет неизвестного игрока и отрицательный лимит', () => {
    const state = teamState();
    expect(() => SET_HAND_LIMIT(state, { playerId: 'nope', value: 5 })).toThrow(/не найден/);
    expect(() => SET_HAND_LIMIT(state, { playerId: '0', value: -1 })).toThrow(/неотрицательное/);
  });
});
