import { describe, expect, it } from 'vitest';
import { SET_MOVEMENT } from '#shared/actions/movement.js';
import { UI_DISCARD_REVEAL } from '#shared/actions/moves.js';
import { createState, discard, hand, player } from '../../fixtures/state.js';

/**
 * SET_MOVEMENT — черновик перемещения действия. Шаги пишутся в черновик, а не в «движение» фазы:
 * по нему движок знает, откуда боец вышел (`origins`), чей это ход и какое усиление было сыграно.
 * Усиление — карта, ушедшая в сброс, и её копия лежит в черновике открыто: чужой руки не видно.
 */
describe('SET_MOVEMENT', () => {
  const opened = () => SET_MOVEMENT(createState(), { op: 'open', playerId: '0' });

  it('open открывает черновик, повторный open — ошибка', () => {
    const state = opened();
    expect(state.movement).toEqual({
      playerId: '0',
      origins: {},
      bonus: 0,
      bonusUsed: false,
      budget: null,
      fighters: null,
      optional: false,
      throughEnemies: false,
      damageOnPass: null,
      healOnPass: null,
      moves: [],
      source: null,
      playedCard: null,
      terrainOnStep: null,
    });
    expect(() => SET_MOVEMENT(state, { op: 'open', playerId: '0' })).toThrow(/уже открыто/);
  });

  it('step пишет origin при первом шаге и не перезаписывает его', () => {
    const state = opened();
    SET_MOVEMENT(state, {
      op: 'step',
      playerId: '0',
      fighterId: 'alpha',
      cellId: 9,
    });
    expect(state.movement.origins).toEqual({ alpha: 8 });
    expect(player(state, '0').fighters[0].currentPosition).toBe(9);

    SET_MOVEMENT(state, {
      op: 'step',
      playerId: '0',
      fighterId: 'alpha',
      cellId: 8,
    });
    expect(state.movement.origins).toEqual({ alpha: 8 });
    expect(player(state, '0').fighters[0].currentPosition).toBe(8);
  });

  it('step отклоняет чужого бойца, чужое перемещение и отсутствие черновика', () => {
    const state = opened();
    expect(() =>
      SET_MOVEMENT(state, {
        op: 'step',
        playerId: '0',
        fighterId: 'beta',
        cellId: 8,
      }),
    ).toThrow(/не ваш/);
    expect(() =>
      SET_MOVEMENT(state, {
        op: 'step',
        playerId: '1',
        fighterId: 'beta',
        cellId: 9,
      }),
    ).toThrow(/чужое перемещение/);

    expect(() =>
      SET_MOVEMENT(createState(), {
        op: 'step',
        playerId: '0',
        fighterId: 'alpha',
        cellId: 9,
      }),
    ).toThrow(/не открыто/);
  });

  it('bonus: карта в сброс, усиление всему действию, один раз', () => {
    const state = opened();
    SET_MOVEMENT(state, { op: 'bonus', playerId: '0', cardId: 'fx_0' });

    expect(state.movement.bonus).toBe(2);
    expect(state.movement.bonusUsed).toBe(true);
    expect(hand(player(state, '0')).map(card => card.instanceId)).toEqual(['atk_0', 'def_0']);
    expect(discard(player(state, '0')).map(card => card.instanceId)).toEqual(['fx_0']);

    expect(() => SET_MOVEMENT(state, { op: 'bonus', playerId: '0', cardId: 'atk_0' })).toThrow(
      /уже использовано/,
    );
  });

  /**
   * Карта усиления видна **всем** и после ухода в сброс: у чужой руки карт не видно, а по открытой
   * карте над сбросом игроки понимают, откуда взялся бонус. Поэтому черновик перемещения несёт копию
   * сброшенной карты, а не только число.
   */
  it('bonus: черновик перемещения помнит открытую карту усиления', () => {
    const state = opened();
    const card = hand(player(state, '0')).find(entry => entry.instanceId === 'fx_0');

    SET_MOVEMENT(state, { op: 'bonus', playerId: '0', cardId: 'fx_0' });

    expect(state.movement.card).toEqual(card);
    expect(state.movement.card).not.toBe(card);
  });

  it('bonus с reveal: сброс ждёт показа до UI_DISCARD_REVEAL', () => {
    const state = opened();
    const card = hand(player(state, '0')).find(entry => entry.instanceId === 'fx_0');

    SET_MOVEMENT(state, { op: 'bonus', playerId: '0', cardId: 'fx_0', reveal: true });

    expect(state.movement.bonusAwaiting).toBe(true);
    expect(state.discardReveal).toMatchObject({
      playerId: '0',
      card,
      bonus: 2,
      awaiting: true,
    });
    expect(state.discardReveal.card).not.toBe(card);

    const seq = state.discardReveal.seq;
    UI_DISCARD_REVEAL(state, { seq });
    expect('bonusAwaiting' in state.movement).toBe(false);
    expect(state.discardReveal.awaiting).toBe(false);
  });

  it('bonus без reveal ничего не ждёт', () => {
    const state = opened();
    SET_MOVEMENT(state, { op: 'bonus', playerId: '0', cardId: 'fx_0' });

    expect('bonusAwaiting' in state.movement).toBe(false);
    expect(state.discardReveal).toBeUndefined();
  });

  it('bonus отклоняет карту без усиления и отсутствующую карту', () => {
    const state = opened();
    player(state, '0').hand.cards.push({
      id: 'ice',
      instanceId: 'plain_0',
      type: 'effect',
      value: 0,
      bonus: 0,
    });

    expect(() => SET_MOVEMENT(state, { op: 'bonus', playerId: '0', cardId: 'plain_0' })).toThrow(
      /нет усиления/,
    );
    expect(() => SET_MOVEMENT(state, { op: 'bonus', playerId: '0', cardId: 'nope_0' })).toThrow(
      /нет в руке/,
    );
    expect(() => SET_MOVEMENT(state, { op: 'bonus', playerId: '0' })).toThrow(/cardId/);
  });

  it('close закрывает перемещение, чужой игрок — нет', () => {
    const state = opened();
    expect(() => SET_MOVEMENT(state, { op: 'close', playerId: '1' })).toThrow(/чужое перемещение/);
    SET_MOVEMENT(state, { op: 'close', playerId: '0' });
    expect(state.movement).toBeNull();
  });

  it('отклоняет неизвестный op', () => {
    expect(() => SET_MOVEMENT(createState(), { op: 'fly', playerId: '0' })).toThrow(/op/);
  });
});
