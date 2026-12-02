import { describe, expect, it } from 'vitest';
import { runAction, runLifecycle } from '#shared/publicApi.js';
import { actionSettled, finishAction, openAction, settleAction } from '#shared/helpers/turn.js';
import { createState, PHASES } from '../../fixtures/state.js';

/**
 * Действие хода — жизненный цикл (`shared/helpers/turn.js`): объявление ставит маркер `state.action`,
 * конец списывает единицу, и делает это **одно место** — `settleAction` в `runAction`. До этого движок
 * списывал действие в момент объявления, и правила карт жили со сдвинутым счётчиком: «первое действие»
 * писали через «потрачено 0» и свойство молчало (карта Евы «Шерсть в твоём стакане»).
 */
const turnState = patch => createState({ phase: PHASES.turn, ...patch });

describe('действие хода: объявление, ход, конец', () => {
  it('объявление ставит маркер и номер, а остаток не трогает', () => {
    const state = turnState({ actionsLeft: 2 });
    openAction(state, { playerId: '0', kind: 'attack' });

    expect(state.action).toEqual({ playerId: '0', kind: 'attack', number: 1 });
    expect(state.turn.actionsLeft).toBe(2);
  });

  it('второе действие поверх открытого не объявить', () => {
    const state = turnState({ actionsLeft: 2 });
    openAction(state, { playerId: '0', kind: 'movement' });
    // действие держит момент перемещения: это не хвост, а живое действие
    state.movement = { playerId: '0', origins: {}, moves: [] };

    expect(() => openAction(state, { playerId: '0', kind: 'attack' })).toThrow(/ещё идёт/);
  });

  it('хвост без моментов и окна снимается сам: иначе «действие ещё идёт» навсегда', () => {
    const state = turnState({ actionsLeft: 2 });
    state.action = { playerId: '0', kind: 'effect', number: 1 };
    state.effect = { source: 'medusa_11_1', steps: [{ status: 'waiting' }] };

    // эффект «Возрождение стаи»: движение закрылось, слот остался висеть без окна
    expect(() => openAction(state, { playerId: '0', kind: 'movement' })).not.toThrow();
    expect(state.effect).toBeNull();
    expect(state.action).toEqual({ playerId: '0', kind: 'movement', number: 2 });
    // хвост всё-таки было действие: оно списано, новое получило следующую единицу
    expect(state.turn.actionsLeft).toBe(1);
  });

  it('без действий действие не открыть', () => {
    const state = turnState({ actionsLeft: 0 });
    expect(() => openAction(state, { playerId: '0', kind: 'attack' })).toThrow(/нет действий/);
  });

  it('конец действия списывает единицу один раз, даже если позовут дважды', () => {
    const state = turnState({ actionsLeft: 2 });
    openAction(state, { playerId: '0', kind: 'movement' });

    finishAction(state);
    expect(state.turn.actionsLeft).toBe(1);
    expect(state.action).toBeNull();

    finishAction(state);
    expect(state.turn.actionsLeft).toBe(1);
  });

  it('последним действием хода остаток не уходит в минус', () => {
    const state = turnState({ actionsLeft: 0 });
    state.action = { playerId: '0', kind: 'attack', number: 2 };

    finishAction(state);
    expect(state.turn.actionsLeft).toBe(0);
  });

  it('пока момент держит ход, действие не закрывается: бой и ожидание итога', () => {
    const state = turnState({ actionsLeft: 2 });
    state.action = { playerId: '0', kind: 'attack', number: 1 };
    state.combat = { stage: 'defense' };
    expect(actionSettled(state)).toBe(false);
    expect(settleAction(state).turn.actionsLeft).toBe(2);

    // бой закрыт, но итог ещё не прочитан: ждёт «Закрыть»
    state.combat = null;
    state.awaitingBattleClose = { playerId: '0', attackerPlayerId: '0', defenderPlayerId: '1' };
    expect(actionSettled(state)).toBe(false);

    delete state.awaitingBattleClose;
    expect(actionSettled(state)).toBe(true);
    expect(settleAction(state).turn.actionsLeft).toBe(1);
  });

  it('runAction списывает действие его концом, а не объявлением', () => {
    // ход уже открыт: иначе `runLifecycle` войдёт в хук и снимет маркер нового хода
    let state = runLifecycle(
      turnState({ actionsLeft: 2, turn: { playerId: '0', actionsLeft: 2 } }),
    );

    state = runAction(state, { type: 'PICK', kind: 'deck', playerId: '0' });
    expect(state.action).toMatchObject({ playerId: '0', kind: 'movement', number: 1 });
    expect(state.turn.actionsLeft).toBe(2);

    state = runAction(state, { type: 'UI_OK', playerId: '0' });
    expect(state.movement).toBeNull();
    expect(state.action).toBeNull();
    expect(state.turn.actionsLeft).toBe(1);
  });
});
