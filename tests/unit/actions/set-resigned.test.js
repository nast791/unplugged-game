import { describe, expect, it } from 'vitest';
import { SET_RESIGNED } from '#shared/actions/base.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * SET_RESIGNED — сдача места: игрок выходит из партии, бойцы уходят с поля. Причину (`menu` | `timeout`)
 * пишет клиент: он один знает, почему отправил сдачу, а окно поражения по ней выбирает строку.
 * Номер выбывания (`outSeq`) нужен, когда сдались все: победителем становится тот, кто выбыл последним.
 */
describe('SET_RESIGNED', () => {
  it('помечает сдачу, убирает бойцов и пишет причину', () => {
    const state = createState();

    SET_RESIGNED(state, { playerId: '1', reason: 'timeout' });

    expect(player(state, '1').resigned).toBe(true);
    expect(player(state, '1').fighters).toEqual([]);
    expect(player(state, '1').resignReason).toBe('timeout');
    expect(player(state, '1').outSeq).toBe(1);
    // второе место не тронуто: сдача одного места партию не заканчивает
    expect(player(state, '0').resigned).toBeUndefined();
    expect(player(state, '0').fighters).toHaveLength(2);
  });

  it('без причины пишет null: текст поражения выбирает клиент', () => {
    const state = createState();
    SET_RESIGNED(state, { playerId: '1' });
    expect(player(state, '1').resignReason).toBeNull();
  });

  it('номер выбывания растёт: кто сдался позже, тот и последний', () => {
    const state = createState();

    SET_RESIGNED(state, { playerId: '1', reason: 'menu' });
    SET_RESIGNED(state, { playerId: '0', reason: 'menu' });

    expect(player(state, '1').outSeq).toBe(1);
    expect(player(state, '0').outSeq).toBe(2);
    expect(state.outSeq).toBe(2);
  });

  it('повторная сдача и неизвестный игрок — ошибки', () => {
    const state = createState();
    SET_RESIGNED(state, { playerId: '1' });

    expect(() => SET_RESIGNED(state, { playerId: '1' })).toThrow(/уже сдался/);
    expect(() => SET_RESIGNED(state, { playerId: 'nope' })).toThrow(/не найден/);
  });
});
