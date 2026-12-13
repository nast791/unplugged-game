import { describe, expect, it } from 'vitest';
import { SET_CARDS } from '#shared/actions/cards.js';
import { createState, card, deck, discard, hand, player } from '../../fixtures/state.js';

/**
 * SET_CARDS — карты в зонах: добор, сброс, перенос, замешивание. Истощение (пустая колода при доборе)
 * живёт здесь же: недостающие карты бьют по своим бойцам, а не молча теряются.
 */
describe('SET_CARDS', () => {
  it('draw забирает верх колоды в руку', () => {
    const state = createState();
    SET_CARDS(state, { playerId: '0', op: 'draw', count: 1 });
    expect(deck(player(state, '0'))).toHaveLength(1);
    expect(hand(player(state, '0'))).toHaveLength(4);
  });

  it('draw не перетасовывает сброс: пустая колода бьёт героя истощением', () => {
    const state = createState();
    SET_CARDS(state, { playerId: '0', op: 'draw', count: 5 });
    expect(deck(player(state, '0'))).toHaveLength(0);
    expect(hand(player(state, '0'))).toHaveLength(5);

    // колода была из 2 карт: 5 − 2 = 3 недостающие карты, по 2 урона за каждую — каждому своему бойцу
    const before = player(state, '0').fighters.find(f => f.id === 'alpha').currentHp;
    SET_CARDS(state, { playerId: '0', op: 'draw', count: 3 });
    expect(player(state, '0').fighters.find(f => f.id === 'alpha').currentHp).toBe(before - 6);
    // истощение платят все бойцы на поле: помощник с 4 здоровья его не пережил
    expect(player(state, '0').fighters.map(f => f.id)).toEqual(['alpha']);
    expect(hand(player(state, '0'))).toHaveLength(5);
  });

  it('discard по cardIds и по количеству', () => {
    const state = createState();
    SET_CARDS(state, { playerId: '0', op: 'discard', cardIds: ['atk_0'] });
    expect(hand(player(state, '0')).map(card => card.instanceId)).toEqual(['def_0', 'fx_0']);
    expect(discard(player(state, '0'))).toHaveLength(1);

    SET_CARDS(state, { playerId: '0', op: 'discard', from: 'deck', count: 2 });
    expect(deck(player(state, '0'))).toHaveLength(0);
    expect(discard(player(state, '0'))).toHaveLength(3);
  });

  it('move переносит карты между зонами', () => {
    const state = createState();
    SET_CARDS(state, {
      playerId: '0',
      op: 'move',
      cardIds: ['fx_0'],
      from: 'hand',
      to: 'discard',
    });
    expect(discard(player(state, '0')).map(card => card.instanceId)).toEqual(['fx_0']);
  });

  it('cardIds принимает объекты факта (CARDS, HAND) наравне с ключами', () => {
    const state = createState();
    SET_CARDS(state, {
      playerId: '0',
      op: 'move',
      from: 'hand',
      to: 'discard',
      cardIds: [{ cardId: 'fx_0', bonus: 2 }, 'def_0'],
    });

    expect(discard(player(state, '0')).map(card => card.instanceId)).toEqual(['fx_0', 'def_0']);
  });

  it('сумма и число карт: `count` у move ограничивает перенос', () => {
    const state = createState();
    const ids = hand(player(state, '0')).map(card => card.instanceId);

    SET_CARDS(state, { playerId: '0', op: 'move', from: 'hand', to: 'discard', cardIds: ids, count: 2 });

    expect(discard(player(state, '0'))).toHaveLength(2);
    expect(hand(player(state, '0'))).toHaveLength(1);
  });

  /**
   * «Замешайте 1 случайную карту с осколком»: без `random` перенос забирал бы первую карту списка,
   * то есть самую давнюю в сбросе. Случайность — последовательность партии, поэтому сид воспроизводим.
   */
  it('move с `random` берёт случайную карту из списка, а не первую', () => {
    const movedShard = seed => {
      const state = createState();
      state.settings = { seed };
      player(state, '0').discard.cards.push(
        card({ id: 'shard_a', instanceId: 'shard_a' }),
        card({ id: 'shard_b', instanceId: 'shard_b' }),
        card({ id: 'shard_c', instanceId: 'shard_c' }),
      );

      SET_CARDS(state, {
        playerId: '0',
        op: 'move',
        from: 'discard',
        to: 'deck',
        cardIds: ['shard_a', 'shard_b', 'shard_c'],
        count: 1,
        random: true,
      });

      const deckIds = deck(player(state, '0')).map(entry => entry.instanceId);
      expect(deckIds).toHaveLength(3);
      return deckIds.find(id => id.startsWith('shard_'));
    };

    expect(movedShard(11)).toBe(movedShard(11));

    const picks = [1, 2, 3, 4, 5].map(movedShard);
    expect(new Set(picks).size).toBeGreaterThan(1);
  });

  it('shuffle детерминирован сидом: тот же сид — тот же порядок', () => {
    const order = seed => {
      const state = createState();
      state.settings = { seed };
      SET_CARDS(state, { playerId: '0', op: 'shuffle', zone: 'deck' });
      return deck(player(state, '0'))
        .map(card => card.instanceId)
        .join(',');
    };

    expect(order(7)).toBe(order(7));
    expect(order(7)).not.toBe(order(8));
  });

  it('отклоняет неверный op, зону и отсутствующую карту', () => {
    const state = createState();
    expect(() => SET_CARDS(state, { playerId: '0', op: 'burn' })).toThrow(/op/);
    expect(() => SET_CARDS(state, { playerId: '0', op: 'discard', from: 'sleeve' })).toThrow(
      /зона/,
    );
    expect(() => SET_CARDS(state, { playerId: '0', op: 'discard', cardId: 'nope_0' })).toThrow(
      /нет в зоне/,
    );
    expect(() => SET_CARDS(state, { playerId: 'missing', op: 'draw' })).toThrow(/не найден/);
  });
});
