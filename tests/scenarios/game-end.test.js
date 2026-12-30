import { describe, expect, it } from 'vitest';
import { SET_HEALTH } from '#shared/actions/health.js';
import { runUi } from '#shared/core.js';
import { promotePendingTargeting } from '#shared/helpers/targeting.js';
import { runAction, runLifecycle } from '#shared/publicApi.js';
import { outOfGameOf, windowModeOf } from '../../app/composables/results/useGameOverState.js';
import eva from '../../server/content/heroes/eva/index.js';
import { view } from '../../server/party.js';
import { createState, PHASES, player } from '../fixtures/state.js';

const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2] },
    { id: 2, neighbors: [1, 3] },
    { id: 3, neighbors: [2] },
  ],
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(fighter => fighter.id === fighterId);

/** alpha (attackRange 2, карта atk_0) на 1, beta на 3 с 1 HP. */
const battleState = () => {
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });
  fighterOf(state, '0', 'alpha').currentPosition = 1;
  fighterOf(state, '0', 'alpha').attackRange = 2;
  fighterOf(state, '0', 'pawn').currentPosition = null;
  fighterOf(state, '1', 'beta').currentPosition = 3;
  fighterOf(state, '1', 'beta').currentHp = 1;
  return state;
};

describe('scenario: конец партии', () => {
  it('смертельный удар завершает партию и нормализует финал', () => {
    let state = battleState();

    state = runAction(state, {
      type: 'PICK',
      kind: 'card',
      id: 'atk_0',
      playerId: '0',
    });
    state = runAction(state, {
      type: 'PICK',
      kind: 'fighter',
      id: 'beta',
      playerId: '0',
    });
    state = runAction(state, { type: 'UI_OK', playerId: '1' });

    expect(state.hook).toBe(PHASES.gameEnd);
    expect(state.winner).toBe('0');
    expect(state.combat).toBeNull();
    expect(state.movement).toBeNull();
    expect(state.turn.actionsLeft).toBe(0);
    expect(player(state, '1').fighters).toHaveLength(0);
    expect(state.players.every(entry => entry._activePhase == null)).toBe(true);

    const ui = runUi(state, '1');
    expect(ui.phase).toBe('finished');
    expect(ui.hint).toBe('Партия завершена: победа — Alpha');
    expect(ui.results.winnerName).toBe('Alpha');

    expect(() => runAction(state, { type: 'PICK', kind: 'deck', playerId: '0' })).toThrow(
      /партия завершена/,
    );
  });

  it('окно последнего боя закрывается и после конца партии', () => {
    let state = battleState();
    state = runAction(state, {
      type: 'PICK',
      kind: 'card',
      id: 'atk_0',
      playerId: '0',
    });
    state = runAction(state, {
      type: 'PICK',
      kind: 'fighter',
      id: 'beta',
      playerId: '0',
    });
    state = runAction(state, { type: 'UI_OK', playerId: '1' });

    expect(state.hook).toBe(PHASES.gameEnd);
    expect(state.awaitingBattleClose).toBeTruthy();

    const closed = runAction(state, { type: 'UI_CLOSE_BATTLE', playerId: '0' });
    expect(closed.awaitingBattleClose ?? null).toBeNull();
    expect(closed.hook).toBe(PHASES.gameEnd);
    expect(closed.winner).toBe('0');
  });

  it('turnStart уводит в gameEnd, когда ходить некому', () => {
    const state = createState({ phase: PHASES.turnEnd, actionsLeft: 0 });
    player(state, '1').fighters[0].currentHp = 0;

    const next = runLifecycle(state);

    expect(next.hook).toBe(PHASES.gameEnd);
    expect(next.winner).toBe('0');
    expect(next.turn.actionsLeft).toBe(0);
    expect(next.players.every(entry => entry._activePhase == null)).toBe(true);
  });

  it('lifecycle на законченной партии не падает: на нём стоит перезагрузка экрана итогов', () => {
    const state = createState({ phase: PHASES.turnEnd, actionsLeft: 0 });
    player(state, '1').fighters[0].currentHp = 0;
    const finishedState = runLifecycle(state);

    // `useGameView.bootstrap` гонит lifecycle на сохранённой в sessionStorage партии, а она может быть
    // уже закончена: отказ при `hook === 'gameEnd'` сломал бы экран итогов после перезагрузки страницы
    const again = runLifecycle({ ...finishedState });

    expect(again.hook).toBe(PHASES.gameEnd);
    expect(again.winner).toBe(finishedState.winner);
  });
});

/**
 * Регресс Евы: гибель с активным жетоном жизни **не заканчивает партию** и не показывает «Вы проиграли».
 * Партия ждёт ответа по окну возврата, а окно поражения закрыло бы доску и сам выбор клетки — возврат
 * стал бы недоступен (баг уже был: смерть объявляла итог, окно поражения перекрывало окно выбора).
 *
 * Проверяется связка слоёв: движок (`hook`/`winner`), проекция (`view` для места Евы) и правило окон
 * итогов (`outOfGameOf` / `windowModeOf`) — то, из чего клиент решает, показывать ли «Вы проиграли».
 */
describe('scenario: Ева и жетон жизни', () => {
  /** Линия 8—11: 8 вода, 9 и 10 пустыня (область возврата), 11 лес. */
  const terrainMap = terrains => ({
    id: 'eva-map',
    name: 'Eva',
    nodes: terrains.map((terrain, index) => ({
      id: 8 + index,
      terrain,
      x: index,
      y: 0,
      neighbors: [8 + index - 1, 8 + index + 1].filter(id => id >= 8 && id < 8 + terrains.length),
    })),
  });

  /** Партия, где за игрока «0» играет Ева со своим паком и одним жетоном жизни. */
  const evaState = ({ token = 'active' } = {}) => {
    const state = createState({
      map: terrainMap(['water', 'desert', 'desert', 'forest']),
      turn: { index: 1, playerId: '0', actedRound: ['0'] },
      _enteredHooks: { gameStart: true, turn: true },
    });
    const me = player(state, '0');
    me.skill = structuredClone(eva.skill);
    me.fighters = [
      {
        id: 'eva',
        name: 'Ева',
        type: 'hero',
        move: eva.heroes[0].move,
        attackRange: eva.heroes[0].attackRange,
        currentHp: eva.heroes[0].hp,
        startHp: eva.heroes[0].hp,
        currentPosition: 9,
      },
    ];
    me.items = [
      { ...structuredClone(eva.items[0]), id: 'life_1', group: 'life', copies: 1, state: token },
    ];
    // бета — в лесу: не занимает область возврата
    player(state, '1').fighters[0].currentPosition = 11;
    return state;
  };

  const killEva = state => {
    SET_HEALTH(state, { fighterId: 'eva', delta: -30, playerId: '1' });
    return promotePendingTargeting(state);
  };

  const evaFighterOf = state => player(state, '0').fighters.find(entry => entry.id === 'eva');

  /** Окна выбора, которые клиент считает «мое место ещё отвечает» (`useGameOver`). */
  const pickWaitOf = seen => [
    ...(seen.targeting == null ? [] : [seen.targeting]),
    ...(seen.pendingTargeting ?? []),
  ];

  /** Какое окно итогов откроет клиент, если партия смотрит за место «0» в первый раз. */
  const windowModeFor = seen => {
    const mine = seen.players.filter(entry => String(entry.id) === '0');
    const outOfGame = outOfGameOf(mine, pickWaitOf(seen));
    const gameFinished = seen.winner != null || seen.hook === PHASES.gameEnd;
    const mode = windowModeOf({ outOfGame, gameFinished, defeatSeen: false });
    return { outOfGame, gameFinished, mode };
  };

  it('жетон активен: партия идёт, итог не объявлен, модалки «Вы проиграли» нет', () => {
    const state = killEva(evaState());

    // движок: партия не закончена, победителя нет — ждём ответа по окну возврата
    expect(state.hook).not.toBe(PHASES.gameEnd);
    expect(state.winner ?? null).toBeNull();
    expect(evaFighterOf(state)).toBeUndefined();

    // клиент: у места Евы открыто окно возврата, поражения нет
    const seen = view(state, '0');
    expect(seen.targeting?.source).toBe('eva_skill');

    const { outOfGame, gameFinished, mode } = windowModeFor(seen);
    expect(outOfGame).toBe(false);
    expect(gameFinished).toBe(false);
    expect(mode).toBe(null);
  });

  it('Ева вернулась: партия продолжается, окон нет', () => {
    const state = killEva(evaState());

    const next = runAction(state, { type: 'PICK', kind: 'cell', id: '10', playerId: '0' });

    expect(evaFighterOf(next)).toMatchObject({ currentHp: 9, currentPosition: '10' });
    const seen = view(next, '0');
    expect(seen.targeting ?? null).toBeNull();
    expect(seen.winner ?? null).toBeNull();
    expect(windowModeFor(seen).mode).toBe(null);
  });

  it('жетон потрачен: партия заканчивается, и поражение показывается честно', () => {
    const state = killEva(evaState({ token: 'inactive' }));

    expect(state.hook).toBe(PHASES.gameEnd);
    expect(state.winner).toBe('1');

    const { outOfGame, gameFinished, mode } = windowModeFor(view(state, '0'));
    expect(outOfGame).toBe(true);
    expect(gameFinished).toBe(true);
    expect(mode).toBe('defeat-final');
  });
});
