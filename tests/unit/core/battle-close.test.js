import { describe, expect, it } from 'vitest';
import { UI_CLOSE_BATTLE } from '#shared/actions/moves.js';

/**
 * Кто закрывает итог битвы (`UI_CLOSE_BATTLE`). Правило: участник боя, а в партии «один человек против
 * ботов» — единственный живой игрок, даже если бой шёл между двумя компьютерами: иначе такое окно
 * снимал бы таймер бота (замечание владельца, m00010 п.2).
 */
const pending = { playerId: 'a', attackerPlayerId: 'a', defenderPlayerId: 'b' };

const stateOf = (players, extra = {}) => ({ awaitingBattleClose: pending, players, ...extra });

const humans = [
  { id: 'a', control: 'human' },
  { id: 'b', control: 'ai' },
];

const bots = [
  { id: 'a', control: 'ai' },
  { id: 'b', control: 'ai' },
  { id: 'me', control: 'human' },
];

describe('UI_CLOSE_BATTLE', () => {
  it('участник боя закрывает итог', () => {
    expect(UI_CLOSE_BATTLE(stateOf(humans), { playerId: 'b' }).awaitingBattleClose).toBeUndefined();
  });

  it('посторонний в hotseat бой не закрывает', () => {
    const hotseat = [...humans, { id: 'two', control: 'human' }, { id: 'c', control: 'human' }];
    expect(() => UI_CLOSE_BATTLE(stateOf(hotseat), { playerId: 'c' })).toThrow(/участник/);
  });

  it('единственный живой игрок закрывает и бой двух компьютеров', () => {
    expect(UI_CLOSE_BATTLE(stateOf(bots), { playerId: 'me' }).awaitingBattleClose).toBeUndefined();
  });

  it('аккаунт с несколькими героями закрывает бой ботов любым своим местом', () => {
    // одно имя места — один аккаунт: два героя за столом против компьютера
    const account = [
      { id: 'a', control: 'ai' },
      { id: 'b', control: 'ai' },
      { id: 'one', control: 'human', name: 'Хозяйка' },
      { id: 'two', control: 'human', name: 'Хозяйка' },
    ];
    expect(UI_CLOSE_BATTLE(stateOf(account), { playerId: 'two' }).awaitingBattleClose).toBe(
      undefined,
    );
    expect(UI_CLOSE_BATTLE(stateOf(account), { playerId: 'one' }).awaitingBattleClose).toBe(
      undefined,
    );
  });

  it('те же места, но с разными именами, — разные аккаунты: чужой бой не закрывают', () => {
    const twoHumans = [
      { id: 'a', control: 'ai' },
      { id: 'b', control: 'ai' },
      { id: 'one', control: 'human', name: 'Первый' },
      { id: 'two', control: 'human', name: 'Второй' },
    ];
    expect(() => UI_CLOSE_BATTLE(stateOf(twoHumans), { playerId: 'two' })).toThrow(/участник/);
  });

  it('в hotseat двух людей бой ботов закрывает только его участник', () => {
    const twoHumans = [...bots, { id: 'two', control: 'human' }];
    expect(() => UI_CLOSE_BATTLE(stateOf(twoHumans), { playerId: 'two' })).toThrow(/участник/);
  });

  it('после конца партии окно закрывает любой игрок', () => {
    const twoHumans = [...bots, { id: 'two', control: 'human' }];
    const state = stateOf(twoHumans, { hook: 'gameEnd' });
    expect(UI_CLOSE_BATTLE(state, { playerId: 'two' }).awaitingBattleClose).toBeUndefined();
  });

  it('без ожидающего итога закрывать нечего', () => {
    expect(() =>
      UI_CLOSE_BATTLE(stateOf(bots, { awaitingBattleClose: null }), { playerId: 'me' }),
    ).toThrow(/уже закрыт/);
  });
});
