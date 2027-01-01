import { describe, expect, it } from 'vitest';
import { SET_COMBAT } from '#shared/actions/combat.js';
import { SET_MOVEMENT } from '#shared/actions/movement.js';
import { SET_TARGETING } from '#shared/actions/targeting.js';
import { RESIGN, UI_BACK, UI_CLOSE_BATTLE, UI_DISCARD_REVEAL, UI_OK } from '#shared/actions/moves.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * Общие moves клиента. `UI_OK` и `UI_BACK` — не экшены, а вход в фазу: кнопку разбирает активная фаза,
 * поэтому без неё это ошибка. `UI_CLOSE_BATTLE` закрывает окно итога битвы, `RESIGN` сдаёт место.
 */
describe('moves: UI_OK и UI_BACK', () => {
  it('делегируют нажатие в активную фазу', () => {
    const state = createState();
    const pressed = [];

    const phase = {
      ok: {
        onPress: (partyState, action) => {
          pressed.push(['ok', action.playerId]);
          return partyState;
        },
      },
      back: {
        onPress: partyState => {
          pressed.push(['back', null]);
          return partyState;
        },
      },
    };

    expect(UI_OK(state, { playerId: '0' }, phase)).toBe(state);
    expect(UI_BACK(state, { playerId: '0' }, phase)).toBe(state);
    expect(pressed).toEqual([
      ['ok', '0'],
      ['back', null],
    ]);
  });

  it('без активной фазы — ошибка', () => {
    const state = createState();
    expect(() => UI_OK(state, { playerId: '0' })).toThrow(/нет активной фазы/);
    expect(() => UI_BACK(state, { playerId: '0' })).toThrow(/нет активной фазы/);
    expect(() => UI_OK(state, { playerId: '0' }, { ok: {} })).toThrow(/нет активной фазы/);
  });
});

describe('moves: UI_CLOSE_BATTLE', () => {
  const withBattleResult = () => {
    const state = createState();
    state.awaitingBattleClose = {
      playerId: '0',
      attackerPlayerId: '0',
      defenderPlayerId: '1',
      combatDamage: 3,
    };
    return state;
  };

  it('участник битвы закрывает итог, и признак «окно открыто» снимается', () => {
    const state = withBattleResult();

    const next = UI_CLOSE_BATTLE(state, { playerId: '1' });

    expect('awaitingBattleClose' in next).toBe(false);
    // входное состояние не меняется: экшен вернул копию
    expect(state.awaitingBattleClose).toBeTruthy();
  });

  it('чужому игроку закрывать нечего', () => {
    const state = withBattleResult();
    state.players.push({ ...structuredClone(state.players[0]), id: '2', name: 'Gamma' });

    expect(() => UI_CLOSE_BATTLE(state, { playerId: '2' })).toThrow(/участник/);
  });

  it('единственный человек за столом закрывает и бой ботов', () => {
    const state = withBattleResult();
    state.players[0].name = 'Аня';
    state.players[1].name = 'Бот';
    state.players[1].control = 'ai';

    const next = UI_CLOSE_BATTLE(state, { playerId: '0' });

    expect('awaitingBattleClose' in next).toBe(false);
  });

  it('без открытого итога — ошибка', () => {
    expect(() => UI_CLOSE_BATTLE(createState(), { playerId: '0' })).toThrow(/уже закрыт/);
  });
});

describe('moves: UI_DISCARD_REVEAL', () => {
  const withReveal = () => {
    const state = createState();
    SET_MOVEMENT(state, { op: 'open', playerId: '0' });
    SET_MOVEMENT(state, { op: 'bonus', playerId: '0', cardId: 'fx_0', reveal: true });
    return state;
  };

  it('снимает ожидание показа карты усиления', () => {
    const state = withReveal();
    expect(state.movement.bonusAwaiting).toBe(true);

    const next = UI_DISCARD_REVEAL(state, { seq: state.discardReveal.seq });

    expect(next.discardReveal.awaiting).toBe(false);
    expect('bonusAwaiting' in next.movement).toBe(false);
  });

  it('чужой seq и повторный вызов ничего не меняют', () => {
    const state = withReveal();
    const same = UI_DISCARD_REVEAL(state, { seq: state.discardReveal.seq + 1 });
    expect(same).toBe(state);

    UI_DISCARD_REVEAL(state, { seq: state.discardReveal.seq });
    expect(UI_DISCARD_REVEAL(state, { seq: state.discardReveal.seq })).toBe(state);
  });
});

describe('moves: RESIGN', () => {
  it('сдача отменяет бой, убирает бойцов и завершает партию', () => {
    const state = createState();
    player(state, '0').fighters[0].attackRange = 2;
    SET_COMBAT(state, { op: 'open', playerId: '0', cardId: 'atk_0' });
    SET_COMBAT(state, { op: 'defense', playerId: '1' });

    RESIGN(state, { playerId: '1', reason: 'menu' });

    expect(state.combat).toBeNull();
    expect(player(state, '1').resigned).toBe(true);
    expect(player(state, '1').fighters).toEqual([]);
    // сдался один — партия закончена, победил оставшийся
    expect(state.hook).toBe('gameEnd');
    expect(state.winner).toBe('0');
  });

  it('снимает перемещение и окно выбора сдавшегося', () => {
    const state = createState();
    SET_MOVEMENT(state, { op: 'open', playerId: '0' });
    SET_TARGETING(state, { op: 'open', playerId: '0', candidates: ['beta'] });

    RESIGN(state, { playerId: '0', reason: 'menu' });

    expect(state.movement).toBeNull();
    expect(state.targeting).toBeNull();
  });

  it('активному игроку сдачу списывает целиком: ход не остаётся за ним', () => {
    const state = createState({ actionsLeft: 2 });

    RESIGN(state, { playerId: '0', reason: 'timeout' });

    expect(state.turn.actionsLeft).toBe(0);
    expect(player(state, '0').resignReason).toBe('timeout');
  });

  it('сдача, которая не заканчивает партию, ход не трогает', () => {
    const state = createState({ actionsLeft: 2 });
    state.players.push({ ...structuredClone(state.players[1]), id: '2', name: 'Gamma' });

    RESIGN(state, { playerId: '1', reason: 'menu' });

    // за столом ещё двое — партия идёт
    expect(state.hook).toBe('turn');
    expect(state.turn.actionsLeft).toBe(2);
  });

  it('отклоняет неизвестного игрока и повторную сдачу', () => {
    const state = createState({ actionsLeft: 2 });
    expect(() => RESIGN(state, { playerId: 'nope' })).toThrow(/не найден/);

    RESIGN(state, { playerId: '0', reason: 'menu' });
    expect(() => RESIGN(state, { playerId: '0', reason: 'menu' })).toThrow(/уже сдался/);
  });
});
