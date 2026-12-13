import { describe, expect, it } from 'vitest';
import { SET_REVEAL } from '#shared/actions/reveal.js';
import { createState, deck, discard, player } from '../../fixtures/state.js';

/**
 * SET_REVEAL — «раскрыть карту»: показать её всем. Раскрыть ≠ забрать: карты остаются на верху колоды,
 * а в публичном слоте `state.reveal` лежит их снимок — его видят обе стороны. Раскрытие живёт до конца
 * битвы: карты либо уходят в сброс владельца, либо под низ колоды.
 */
describe('SET_REVEAL', () => {
  /** Идёт бой: раскрывать карты можно только в бою. */
  const withCombat = () => {
    const state = createState();
    state.combat = { stage: 'defense', attackerPlayerId: '0', defenderPlayerId: '1' };
    return state;
  };

  it('open записывает снимок верхних карт колоды и не забирает их', () => {
    const state = withCombat();

    SET_REVEAL(state, { op: 'open', of: '0', count: 1 });

    expect(state.reveal).toHaveLength(1);
    expect(state.reveal[0]).toMatchObject({ playerId: '0', source: null });
    // верх колоды — последняя карта: именно она и раскрыта
    expect(state.reveal[0].cards).toHaveLength(1);
    expect(state.reveal[0].cards[0]).toMatchObject({
      cardId: 'deck_b_0',
      name: 'DeckB',
      type: 'effect',
      bonus: 1,
    });
    expect(deck(player(state, '0'))).toHaveLength(2);
  });

  it('`of: self` раскрывает свою колоду, без `of` — колоду активного игрока', () => {
    const state = withCombat();

    SET_REVEAL(state, { op: 'open', of: 'self', playerId: '0' });

    expect(state.reveal[0].playerId).toBe('0');
  });

  it('повторное раскрытие той же колоды — ошибка', () => {
    const state = withCombat();
    SET_REVEAL(state, { op: 'open', of: '0' });

    expect(() => SET_REVEAL(state, { op: 'open', of: '0' })).toThrow(/уже раскрыта/);
  });

  it('пустая колода — не ошибка: снимок выходит пустым', () => {
    const state = withCombat();
    player(state, '0').deck.cards = [];

    SET_REVEAL(state, { op: 'open', of: '0' });

    expect(state.reveal[0].cards).toEqual([]);
  });

  it('discard отправляет раскрытые карты в сброс владельца и снимает снимок', () => {
    const state = withCombat();
    SET_REVEAL(state, { op: 'open', of: '0' });

    SET_REVEAL(state, { op: 'discard', of: '0' });

    expect(discard(player(state, '0')).map(card => card.instanceId)).toEqual(['deck_b_0']);
    expect(deck(player(state, '0'))).toHaveLength(1);
    expect(state.reveal).toBeNull();
  });

  it('bottom кладёт раскрытые карты под низ колоды (начало массива)', () => {
    const state = withCombat();
    SET_REVEAL(state, { op: 'open', of: '0' });

    SET_REVEAL(state, { op: 'bottom', of: '0' });

    expect(deck(player(state, '0')).map(card => card.instanceId)).toEqual(['deck_b_0', 'deck_a_0']);
    expect(state.reveal).toBeNull();
  });

  it('отклоняет раскрытие вне боя, сброс нераскрытой колоды и неизвестный op', () => {
    const outside = createState();
    expect(() => SET_REVEAL(outside, { op: 'open', of: '0' })).toThrow(/только в битве/);

    const state = withCombat();
    expect(() => SET_REVEAL(state, { op: 'discard', of: '0' })).toThrow(/не раскрыта/);
    expect(() => SET_REVEAL(state, { op: 'open', of: '0' })).not.toThrow();
    expect(() => SET_REVEAL(state, { op: 'open', of: 'nope' })).toThrow(/уже раскрыта|не найден/);
    expect(() => SET_REVEAL(state, { op: 'peek', of: '0' })).toThrow(/op/);
  });
});
