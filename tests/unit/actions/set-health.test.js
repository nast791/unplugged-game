import { describe, expect, it } from 'vitest';
import { SET_HEALTH } from '#shared/actions/health.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * SET_HEALTH — урон и лечение. Боец с 0 HP уходит с поля в `player.lost`, и оттуда его возвращает
 * `REVIVE_FIGHTER`; поэтому урон и гибель проверяются вместе: «повержен» — это не отрицательное HP,
 * а уход в `lost` с записью, по которой живут окна итогов и умение возврата.
 */
describe('SET_HEALTH', () => {
  it('наносит урон и лечит в пределах startHp', () => {
    const state = createState();
    player(state, '0').fighters[0].startHp = 15;

    SET_HEALTH(state, { fighterId: 'alpha', delta: -5 });
    expect(player(state, '0').fighters[0].currentHp).toBe(10);

    SET_HEALTH(state, { fighterId: 'alpha', delta: 10 });
    expect(player(state, '0').fighters[0].currentHp).toBe(15);
  });

  it('убирает бойца с 0 HP и пишет клетку гибели', () => {
    const state = createState();
    SET_HEALTH(state, { fighterId: 'pawn', delta: -4 });

    expect(player(state, '0').fighters.map(f => f.id)).toEqual(['alpha']);
    expect(player(state, '0').lost.map(f => f.id)).toEqual(['pawn']);
    expect(state.lastDeath).toMatchObject({ fighterId: 'pawn', playerId: '0', cellId: '9' });
  });

  it('бьёт список целей', () => {
    const state = createState();
    SET_HEALTH(state, { fighterIds: ['alpha', 'pawn'], delta: -2 });
    expect(player(state, '0').fighters.map(f => f.currentHp)).toEqual([13, 2]);
  });

  it('ушедшего с поля бойца пропускает без ошибки', () => {
    const state = createState();
    expect(() => SET_HEALTH(state, { fighterId: 'nope', delta: -1 })).not.toThrow();
    expect(player(state, '0').fighters.map(f => f.id)).toEqual(['alpha', 'pawn']);
  });

  it('`damage` — урон положительным числом (знак ставит действие)', () => {
    const state = createState();
    SET_HEALTH(state, { fighterId: 'alpha', damage: 3 });
    expect(player(state, '0').fighters[0].currentHp).toBe(12);
  });

  it('запоминает максимальный урон за одно действие, а не за партию', () => {
    const state = createState();
    SET_HEALTH(state, { fighterId: 'beta', delta: -4, playerId: '0' });
    SET_HEALTH(state, { fighterId: 'beta', delta: -2, playerId: '0' });

    expect(player(state, '0').stats.damageDealt).toBe(6);
    expect(player(state, '0').stats.maxHit).toBe(4);

    SET_HEALTH(state, { fighterId: 'beta', delta: -5, playerId: '0' });
    expect(player(state, '0').stats.maxHit).toBe(5);
  });

  it('лечение пишет восстановленное здоровье получателю', () => {
    const state = createState();
    player(state, '0').fighters[0].startHp = 15;
    player(state, '0').fighters[0].currentHp = 10;

    SET_HEALTH(state, { fighterId: 'alpha', delta: 3 });
    expect(player(state, '0').stats.healed).toBe(3);

    SET_HEALTH(state, { fighterId: 'alpha', delta: 10 });
    expect(player(state, '0').stats.healed).toBe(5);
  });

  it('истощение и урон карты пишутся в свои счётчики', () => {
    const state = createState();
    SET_HEALTH(state, { fighterId: 'beta', delta: -2, exhaustion: true });
    expect(player(state, '1').stats.exhaustionDamage).toBe(2);

    SET_HEALTH(state, {
      fighterId: 'beta',
      delta: -3,
      playerId: '0',
      playedCard: { id: 'fx', title: 'Fx', type: 'effect' },
    });
    expect(player(state, '0').cardStats.fx).toMatchObject({
      title: 'Fx',
      type: 'effect',
      damage: 3,
    });
  });

  it('лечение не поднимает выше startHp, урон не опускает ниже нуля', () => {
    const state = createState();
    player(state, '0').fighters[0].startHp = 12;
    player(state, '0').fighters[0].currentHp = 10;

    SET_HEALTH(state, { fighterId: 'alpha', delta: 50 });
    expect(player(state, '0').fighters[0].currentHp).toBe(12);

    SET_HEALTH(state, { fighterId: 'alpha', delta: -50 });
    // герой пал — вместе с ним с поля уходит и его свита
    expect(player(state, '0').fighters).toEqual([]);
    expect(player(state, '0').lost.map(f => f.id).sort()).toEqual(['alpha', 'pawn']);
  });

  it('отклоняет нулевой delta и пустой список целей', () => {
    const state = createState();
    expect(() => SET_HEALTH(state, { fighterId: 'alpha', delta: 0 })).toThrow(/delta/);
    expect(() => SET_HEALTH(state, { delta: -1 })).toThrow(/fighterId/);
  });
});
