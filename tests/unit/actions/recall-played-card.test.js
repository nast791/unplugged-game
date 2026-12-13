import { describe, expect, it } from 'vitest';
import { RECALL_PLAYED_CARD } from '#shared/actions/recall.js';
import { createState, discard, hand, player } from '../../fixtures/state.js';

/**
 * RECALL_PLAYED_CARD — вернуть в руку карту, которой только что сыграли, со сдвигом значения
 * («Вечный огонь» Ифрита: каждый возврат на 1 слабее, на нуле карта выгорает). Карта берётся по
 * самой копии (`playedCard`), а не по id: у копий своё значение, и выгорает именно сыгранная.
 * В окне «после битвы» карта ещё лежит в бою — тогда её помечают `combat.recalled`, чтобы закрытие
 * боя не отправило её в сброс повторно.
 */
describe('RECALL_PLAYED_CARD', () => {
  const ember = (patch = {}) => ({
    id: 'ember',
    instanceId: 'ember_0',
    title: 'Ember',
    type: 'attack',
    value: 3,
    bonus: 1,
    ...patch,
  });

  /** Карта уже в сбросе: её разыграли и бой закрыли. */
  const withDiscard = (card = ember()) => {
    const state = createState();
    player(state, '0').discard.cards.push(card);
    return state;
  };

  it('возвращает карту в руку со сдвигом значения', () => {
    const state = withDiscard();

    RECALL_PLAYED_CARD(state, {
      playerId: '0',
      playedCard: ember(),
      valueDelta: -1,
    });

    expect(hand(player(state, '0')).map(entry => entry.instanceId)).toContain('ember_0');
    expect(hand(player(state, '0')).find(entry => entry.instanceId === 'ember_0').value).toBe(2);
    expect(discard(player(state, '0'))).toHaveLength(0);
  });

  it('на нуле карта выгорает: в руку не идёт, в сбросе остаётся с нулём', () => {
    const state = withDiscard(ember({ value: 1 }));

    RECALL_PLAYED_CARD(state, {
      playerId: '0',
      playedCard: ember({ value: 1 }),
      valueDelta: -1,
    });

    expect(hand(player(state, '0')).map(entry => entry.instanceId)).not.toContain('ember_0');
    expect(discard(player(state, '0'))[0].value).toBe(0);
  });

  it('карту с пометкой `noReturn` не возвращает', () => {
    const state = withDiscard(ember({ noReturn: true }));

    RECALL_PLAYED_CARD(state, {
      playerId: '0',
      playedCard: ember({ noReturn: true }),
      valueDelta: -1,
    });

    expect(hand(player(state, '0')).map(entry => entry.instanceId)).not.toContain('ember_0');
    expect(discard(player(state, '0'))).toHaveLength(1);
  });

  it('в бою возвращает карту из слота боя и помечает её, чтобы закрытие боя не сбросило её снова', () => {
    const state = createState();
    const card = ember();
    state.combat = {
      stage: 'reveal',
      attackerPlayerId: '0',
      defenderPlayerId: '1',
      attackCard: card,
    };

    RECALL_PLAYED_CARD(state, { playerId: '0', playedCard: card, valueDelta: -1 });

    expect(state.combat.recalled).toEqual({ attackCard: true });
    expect(state.combat.attackCard.value).toBe(2);
    expect(hand(player(state, '0')).map(entry => entry.instanceId)).toContain('ember_0');
    expect(discard(player(state, '0'))).toHaveLength(0);
  });

  it('без `playedCard` (правило звала способность) ничего не делает', () => {
    const state = withDiscard();
    const before = hand(player(state, '0')).length;

    RECALL_PLAYED_CARD(state, { playerId: '0', valueDelta: -1 });

    expect(hand(player(state, '0'))).toHaveLength(before);
    expect(discard(player(state, '0'))).toHaveLength(1);
  });

  it('карты нет ни в бою, ни в сбросе — молчит, а не падает', () => {
    const state = createState();

    expect(() =>
      RECALL_PLAYED_CARD(state, { playerId: '0', playedCard: ember(), valueDelta: -1 }),
    ).not.toThrow();
    expect(hand(player(state, '0'))).toHaveLength(3);
  });

  it('отклоняет неизвестного игрока', () => {
    const state = withDiscard();
    expect(() => RECALL_PLAYED_CARD(state, { playerId: 'nope' })).toThrow(/не найден/);
  });
});
