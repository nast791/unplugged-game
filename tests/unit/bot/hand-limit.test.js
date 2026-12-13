import { describe, expect, it } from 'vitest';
import { actionsFor } from '../../../bot/play/decide.js';
import { createState, fighter } from '../../fixtures/state.js';

/**
 * Сброс руки в конце хода: бот должен отдавать **дешёвые** карты, а не сильнейшие. Раньше фаза
 * `handLimit` перечислялась общим ходом, и вес сильной атаки был выше — бот выбрасывал именно её
 * (замечание владельца по партии `game_mx0fkuc1_44w11w`: «Дороти скидывает карты атаки, которыми надо
 * бить ворон»).
 */
const card = (id, type, value, bonus = 0) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type,
  value,
  bonus,
  fighter: 'alpha',
});

const overLimitState = () => {
  const cards = [
    card('strong', 'attack', 5, 3),
    card('weak', 'attack', 1, 0),
    card('def1', 'defense', 2, 1),
    card('def2', 'defense', 2, 1),
    card('mid1', 'attack', 3, 1),
    card('mid2', 'attack', 3, 1),
    card('mid3', 'hybrid', 3, 1),
    card('mid4', 'hybrid', 3, 1),
    card('mid5', 'attack', 3, 1),
  ];
  const state = createState({
    turn: { playerId: '0', actionsLeft: 0, actionsTotal: 2 },
  });
  state._enteredHooks = { turn: true };
  state.players[0].heroId = 'dorothy';
  state.players[0].hand = { visibility: [], cards };
  state.players[0].fighters = [
    fighter({ id: 'alpha', name: 'Alpha', type: 'hero', currentPosition: 8, currentHp: 13 }),
  ];
  return state;
};

describe('сброс руки: дешёвое уходит, козырь остаётся', () => {
  it('вес сброса у слабой карты выше, чем у сильной', () => {
    const state = overLimitState();
    const options = actionsFor(state, '0', { policy: 'trade' });
    const weightOf = id => options.find(entry => entry.action.id === `${id}_1`)?.weight ?? null;

    // надбавка за перебор руки (`CARD_OVERFLOW_BONUS`) умножает вес **всех** карт одинаково, поэтому
    // проверяется порядок: предлагается ровно одна — самая дешёвая, остальные получают вес 0
    expect(weightOf('weak')).toBeGreaterThan(0);
    expect(weightOf('strong')).toBe(0);
    expect(weightOf('def1')).toBe(0);
    expect(weightOf('mid1')).toBe(0);
  });
});
