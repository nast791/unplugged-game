import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Компьютер и итог битвы (`app/composables/game/useGameAi.js`): пока окно показывает итог битвы,
 * цикл компьютера стоит и не шлёт действий. Иначе в партии против компьютера следующий его ход
 * открывал новый бой и стирал итог раньше, чем игрок успевал его прочитать (m00001).
 *
 * Мокаем только то, что нужно циклу снаружи: смотрящий сторона партии и скорость анимации.
 */
vi.mock('~/composables/settings/useSettings.js', () => ({
  useSettings: () => ({ duration: () => 0 }),
}));

vi.mock('~/composables/game/useGameView.js', async () => {
  const { ref } = await import('vue');
  const { runAction } = await import('#shared/publicApi.js');

  const hostState = ref(null);
  const view = ref({ settings: { heroes: [{ heroId: 'anubis', control: 'ai' }] } });
  const sendAction = vi.fn(async action => {
    hostState.value = runAction(hostState.value, action);
    return hostState.value;
  });

  return { useGameView: () => ({ hostState, view, sendAction }) };
});

import { runAction } from '#shared/publicApi.js';
import { battleResultShown } from '~/composables/battle/useBattleGate.js';
import {
  battleClosesByHuman,
  useGameAi,
  waitForBattleClose,
  waitForBattleResult,
} from '~/composables/game/useGameAi.js';
import { useGameView } from '~/composables/game/useGameView.js';
import { isAiSeat } from '../../../bot/play/ai.js';
import { actionsFor, actorOf, createDuel, pickWeighted } from '../../../bot/play/duel.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const waitUntil = async (predicate, ms) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await sleep(20);
  }
  return false;
};

/** Довести партию до хода компьютера: расстановку играет человек. */
const advanceToAi = () => {
  let state = createDuel(5, 'client_ai_result', { vsAi: true });
  const rng = { value: 5 };

  for (let step = 0; step < 40; step += 1) {
    const actor = actorOf(state);
    if (actor == null || isAiSeat(state, actor)) return state;
    const options = actionsFor(state, actor, { policy: 'greedy' });
    state = runAction(state, { ...pickWeighted(rng, options), playerId: actor });
  }

  throw new Error('компьютер так и не получил ход');
};

beforeEach(() => {
  battleResultShown().value = false;
});

describe('компьютер ждёт итог битвы', () => {
  it('без итога на экране отпускает сразу', async () => {
    const promise = waitForBattleResult();
    expect(promise).toBeInstanceOf(Promise);
    await expect(promise).resolves.toBeUndefined();
  });

  it('не шлёт действий, пока итог на экране, и продолжает после кнопки', async () => {
    const { hostState, sendAction } = useGameView();
    hostState.value = advanceToAi();

    battleResultShown().value = true;
    useGameAi();

    await sleep(400);
    expect(sendAction).not.toHaveBeenCalled();

    battleResultShown().value = false;
    expect(await waitUntil(() => sendAction.mock.calls.length > 0, 15000)).toBe(true);
  }, 30000);
});

/**
 * Бой, в котором играет живой человек, компьютер не закрывает (просьба владельца): раньше он жал
 * `UI_CLOSE_BATTLE` за ним, окно с итогом пропадало само, и прочитать карты было нельзя.
 *
 * В партии «один человек против ботов» человек закрывает и бой двух компьютеров — иначе такое окно
 * снимал бы таймер бота, и игрок ждал бы чужого клика (замечание владельца, m00010 п.2).
 */
describe('бой с человеком закрывает человек', () => {
  const pending = { playerId: 'a', attackerPlayerId: 'a', defenderPlayerId: 'b' };
  const players = [
    { id: 'a', control: 'human' },
    { id: 'b', control: 'ai' },
  ];

  it('человеческая сторона отличается от компьютерной, а место без признака — человеческое', () => {
    expect(battleClosesByHuman(pending, players)).toBe(true);
    expect(
      battleClosesByHuman(pending, [
        { id: 'a', control: 'ai' },
        { id: 'b', control: 'ai' },
      ]),
    ).toBe(false);
    expect(battleClosesByHuman(pending, [{ id: 'a' }, { id: 'b', control: 'ai' }])).toBe(true);
    // бой не ждёт закрытия — стороне неоткуда взяться
    expect(battleClosesByHuman(null, players)).toBe(false);
  });

  it('единственный живой игрок закрывает и бой двух компьютеров', () => {
    const bots = [
      { id: 'a', control: 'ai' },
      { id: 'b', control: 'ai' },
      { id: 'me', control: 'human' },
    ];
    expect(battleClosesByHuman(pending, bots)).toBe(true);
    // в hotseat двух людей чужой бой закрывает компьютер своим таймером
    expect(
      battleClosesByHuman(pending, [
        { id: 'a', control: 'ai' },
        { id: 'b', control: 'ai' },
        { id: 'me', control: 'human' },
        { id: 'two', control: 'human' },
      ]),
    ).toBe(false);
  });

  it('один аккаунт с несколькими героями — тот же единственный человек', () => {
    // места одного аккаунта названы одним именем: это не два игрока, а два героя одного
    const account = [
      { id: 'a', control: 'ai' },
      { id: 'b', control: 'ai' },
      { id: 'one', control: 'human', name: 'Хозяйка' },
      { id: 'two', control: 'human', name: 'Хозяйка' },
    ];
    expect(battleClosesByHuman(pending, account)).toBe(true);
    // разные имена — разные люди за столом: ждём участника
    const hotseat = account.map(player => ({ ...player, name: `имя-${player.id}` }));
    expect(battleClosesByHuman(pending, hotseat)).toBe(false);
  });

  it('пока человек не закрыл бой, ожидание не кончается', async () => {
    const { hostState } = useGameView();
    hostState.value = { awaitingBattleClose: pending };

    let closed = false;
    const promise = waitForBattleClose(hostState).then(() => {
      closed = true;
    });

    await sleep(50);
    expect(closed).toBe(false);

    hostState.value = { awaitingBattleClose: null };
    await promise;
    expect(closed).toBe(true);
  });

  it('закрывать было нечего — ожидание отпускает сразу', async () => {
    const { hostState } = useGameView();
    hostState.value = { awaitingBattleClose: null };

    await expect(waitForBattleClose(hostState)).resolves.toBeUndefined();
  });
});
