import { describe, expect, it } from 'vitest';
import { createGame } from '../../../server/create.js';
import { load } from '../../../server/party.js';
import { runAction, runUi } from '#shared/publicApi.js';
import { startAreaCellIds, numberedCellId } from '#shared/helpers/placement.js';
import place from '#shared/phases/place.js';
import { aiStep, think } from '../../../bot/play/ai.js';
import { AI_TIME_MS } from '../../../app/composables/game/useGameAi.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

const create = () => {
  createGame(
    {
      mapId: 'generated',
      mode: 'hotseat',
      heroes: [
        { heroId: 'medusa', team: 'A', order: 1, control: 'human' },
        { heroId: 'dorothy', team: 'B', order: 2, control: 'human' },
      ],
    },
    { testId: 'place_auto', testSeed: 5 },
  );
  return load('place_auto');
};

const placeAll = (state, playerId = 'medusa') => {
  let run = state;
  const p = player(run, playerId);
  const free = new Set(startAreaCellIds(run, playerId).map(String));
  free.delete(String(numberedCellId(run, playerId)));
  for (const fighter of p.fighters) {
    if (fighter.currentPosition != null) {
      free.delete(String(fighter.currentPosition));
      continue;
    }
    const cell = [...free][0];
    free.delete(cell);
    run = runAction(run, {
      type: 'PICK',
      kind: 'cell',
      id: Number(cell),
      fighterId: fighter.id,
      playerId,
    });
  }
  return run;
};

describe('расстановка: подтверждение без нажатия «ОК»', () => {
  /**
   * Героя без помощников в пуле пока нет — такой пак появится в сезоне. Сама ветка «нечего
   * расставлять» от контента не зависит, поэтому её состояние собираем руками: один герой, и он уже
   * стоит на своей номерной клетке.
   */
  const soloHeroState = () => {
    const state = createState({
      hook: PHASES.gameStart,
      map: {
        id: 'test',
        name: 'Test',
        nodes: [
          { id: 1, neighbors: [2], terrain: ['lava'], heroStart: true, position: 1 },
          { id: 2, neighbors: [1, 3], terrain: ['lava'], heroStart: true, position: 2 },
          { id: 3, neighbors: [2], terrain: ['lava'] },
        ],
      },
    });
    const seat = player(state, '0');
    seat.placementReady = false;
    seat.fighters = [
      fighter({ id: 'alpha', type: 'hero', currentHp: 10, currentPosition: 1, move: 2 }),
    ];
    return state;
  };

  it('герой без помощников подтверждается сам: расставлять нечего, двигать его нельзя', () => {
    const state = soloHeroState();
    const next = place.enter(state, '0');

    expect(player(next, '0').placementReady).toBe(true);
    expect(player(next, '0').fighters).toHaveLength(1);
  });

  it('у кого есть кого расставлять — «ОК» остаётся за игроком', () => {
    const created = create();
    expect(player(created, 'medusa').placementReady).toBe(false);

    const placed = placeAll(placeAll(created, 'medusa'), 'dorothy');
    expect(player(placed, 'medusa').placementReady).toBe(false);
    expect(player(placed, 'dorothy').placementReady).toBe(false);
    expect(placed.hook).toBe('gameStart');

    const medusaReady = runAction(placed, { type: 'UI_OK', playerId: 'medusa' });
    expect(player(medusaReady, 'medusa').placementReady).toBe(true);
    // второй игрок ещё не подтвердил — партия ждёт его «ОК»
    expect(medusaReady.hook).toBe('gameStart');

    const ready = runAction(medusaReady, { type: 'UI_OK', playerId: 'dorothy' });

    expect(ready.hook).toBe('turn');
    expect(ready.turn.playerId).toBe('medusa');
  });

  it('все бойцы стоят — подсказка просит подтвердить, а не расставлять', () => {
    const placed = placeAll(create());

    expect(runUi(placed, 'medusa').hint).toBe(
      'Все бойцы расставлены — подтвердите расстановку кнопкой «ОК»',
    );
  });
});

describe('расстановка: компьютер подтверждается сам', () => {
  /** Партия в `vs_ai`: человек первым местом, компьютер вторым — расстановка идёт по местам. */
  const createVsAi = (aiHeroId = 'anubis') => {
    createGame(
      {
        mapId: 'generated',
        mode: 'vs_ai',
        heroes: [
          { heroId: 'medusa', team: 'A', order: 1, control: 'human' },
          { heroId: aiHeroId, team: 'B', order: 2, control: 'ai' },
        ],
      },
      { testId: 'place_ai', testSeed: 5 },
    );
    return load('place_ai');
  };

  /** Человек расставил бойцов и подтвердил кнопкой — ход за компьютером. */
  const humanReady = () => {
    const placed = placeAll(createVsAi(), 'medusa');
    return runAction(placed, { type: 'UI_OK', playerId: 'medusa' });
  };

  /**
   * Расстановка компьютера его же кодом (`bot/play/ai.js`), как это делает клиент в `vs_ai`. Ход берём
   * у `think` для самого компьютера: в живой партии он и есть действующий (`actorOf`), а здесь второй слот
   * — чтобы не зависеть от порядка мест.
   */
  const aiPlaceAll = state => {
    let run = state;
    const moves = [];
    for (let step = 0; step < 24; step += 1) {
      const { action } = think(run, 'anubis', { timeMs: AI_TIME_MS });
      if (action == null) break;
      moves.push(action);
      run = runAction(run, { ...action, playerId: 'anubis' });
    }
    return { state: run, moves };
  };

  it('после последнего бойца слот компьютера готов, не дожидаясь конца расстановки', () => {
    const { state, moves } = aiPlaceAll(humanReady());

    expect(moves.length).toBeGreaterThan(0);
    expect(player(state, 'anubis').fighters.every(f => f.currentPosition != null)).toBe(true);
    expect(player(state, 'anubis').placementReady).toBe(true);
    expect(player(state, 'medusa').placementReady).toBe(true);
    expect(state.hook).toBe('turn');
  });

  /**
   * Компьютер доходит до состояния «расстановка подтверждена» ровно на своём последнем бойце: решений
   * движок ему больше не предлагает (`aiStep` пуст), значит и цикл клиента
   * (`app/composables/game/useGameAi.js`) останавливается сам — ждать ему нечего.
   */
  it('готовому компьютеру движок больше не предлагает решений — цикл останавливается сам', () => {
    const before = humanReady();

    expect(aiStep(before, { timeMs: AI_TIME_MS })?.playerId).toBe('anubis');

    const { state } = aiPlaceAll(before);

    expect(think(state, 'anubis', { timeMs: AI_TIME_MS }).action).toBeNull();
    expect(aiStep(state, { timeMs: AI_TIME_MS })).toBeNull();
    expect(runUi(state, 'anubis').controls.ok.visible).toBe(false);
    expect(state.hook).toBe('turn');
  });

  it('компьютер подтверждается до того, как человек нажал «ОК»: подсказка расстановки у него гаснет', () => {
    const humanPlaced = placeAll(createVsAi(), 'medusa');

    expect(player(humanPlaced, 'medusa').placementReady).toBe(false);
    expect(runUi(humanPlaced, 'medusa').hint).toBe(
      'Все бойцы расставлены — подтвердите расстановку кнопкой «ОК»',
    );
    // партия ждёт человека: компьютер подтвердится сам, когда до него дойдёт очередь
    expect(humanPlaced.hook).toBe('gameStart');
  });
});
