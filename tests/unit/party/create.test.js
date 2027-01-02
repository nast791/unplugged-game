import { describe, expect, it } from 'vitest';
import { playerLabel } from '#shared/helpers/base.js';
import { load, view } from '../../../server/party.js';
import { createGame, createGameResponse } from '../../../server/create.js';
import { sortPlayersByTeam } from '../../../server/builders.js';
import { maps } from '../../../server/content/index.js';

const validBody = {
  mapId: 'generated',
  mode: 'vs_ai',
  heroes: [
    { heroId: 'eva', team: 'A', order: 1, control: 'human' },
    { heroId: 'dorothy', team: 'B', order: 2, control: 'ai' },
  ],
};

describe('POST /api/game/create', () => {
  it('очередь умений включается только у хоста живой партии', () => {
    const direct = createGame({ ...validBody }, { testId: 'no-journal', testSeed: 1 });
    expect(direct.journal).toBeUndefined();
    expect(direct.skillEvents).toBeUndefined();

    const { host } = createGameResponse(
      { ...validBody },
      { testId: 'with-journal', testSeed: 1 },
    );
    expect(host.journal).toBe(true);
    expect(host.skillEvents).toEqual([]);
  });

  it('createGame → state на сервере; неподтверждённая расстановка чужих позиций не отдаёт', () => {
    createGame(
      {
        ...validBody,
        mode: 'hotseat',
        heroes: [
          { heroId: 'eva', team: 'A', order: 1, control: 'human' },
          { heroId: 'anubis', team: 'B', order: 2, control: 'human' },
        ],
      },
      { testId: 'test_game', testSeed: 42 },
    );
    const state = load('test_game');
    expect(state.settings.seed).toBe(42);
    expect(state.players[0].hand.cards).toHaveLength(5);

    const v = view(state, 'eva');
    expect(v.id).toBe('test_game');
    expect(v.settings.seed).toBeUndefined();
    // сосед ещё расставляется — его позиций не видно; свои видны всегда
    expect(
      v.players.find(p => p.id === 'anubis').fighters.find(f => f.type === 'hero').currentPosition,
    ).toBeNull();
    expect(
      v.players.find(p => p.id === 'eva').fighters.find(f => f.type === 'hero').currentPosition,
    ).not.toBeNull();
    expect(state._enteredHooks?.gameStart).toBe(true);
    expect(v.ui?.phase).toBe('place');
  });

  /**
   * Правило игры: до конца расстановки чужую расстановку не видит никто — ни свои бойцы, ни готовность
   * соперника её не открывают. Флаг готовности (`placementReady`) открыт: по нему плашка лимита
   * снимается, а «не на поле» решает панель места (`GameHeroList`).
   */
  it('командная игра: союзник не видит руку союзника, свою видит', () => {
    createGame(
      {
        mapId: 'generated',
        mode: 'teams',
        heroes: [
          { heroId: 'eva', team: 'A', order: 1, control: 'human' },
          { heroId: 'anubis', team: 'A', order: 2, control: 'ai' },
          { heroId: 'dorothy', team: 'B', order: 3, control: 'ai' },
          { heroId: 'ifrit', team: 'B', order: 4, control: 'ai' },
        ],
      },
      { testId: 'test_team_hand', testSeed: 11 },
    );
    const state = load('test_team_hand');
    const allyView = view(state, 'anubis');
    const ally = allyView.players.find(entry => entry.id === 'eva');
    const own = allyView.players.find(entry => entry.id === 'anubis');

    expect(ally.hand.cards).toBeUndefined();
    expect(own.hand.cards).toHaveLength(5);
    expect(view(state, 'eva').players.find(entry => entry.id === 'eva').hand.cards).toHaveLength(5);
  });

  it('пока идёт расстановка, чужие позиции не отдаются — даже у подтвердившегося слота', () => {
    createGame(
      {
        mapId: 'generated',
        mode: 'vs_ai',
        heroes: [
          { heroId: 'eva', team: 'A', order: 1, control: 'human' },
          { heroId: 'anubis', team: 'B', order: 2, control: 'ai' },
        ],
      },
      { testId: 'ready_flag', testSeed: 5 },
    );
    const state = load('ready_flag');
    const anubis = state.players.find(p => p.id === 'anubis');
    const cells = anubis.fighters.map((fighter, index) => ({
      ...fighter,
      currentPosition: 5 + index,
    }));
    const patched = placementReady => ({
      ...state,
      players: state.players.map(p =>
        p.id === 'anubis' ? { ...p, fighters: cells, placementReady } : p,
      ),
    });

    for (const ready of [false, true]) {
      const shown = view(patched(ready), 'eva').players.find(p => p.id === 'anubis');
      expect(shown.placementReady).toBe(ready);
      expect(shown.fighters.every(f => f.currentPosition === null)).toBe(true);
    }
  });

  it('mode по умолчанию — vs_ai', () => {
    createGame(
      {
        mapId: 'generated',
        heroes: [
          { heroId: 'eva', team: 'A', order: 1, control: 'human' },
          { heroId: 'dorothy', team: 'B', order: 2, control: 'ai' },
        ],
      },
      { testId: 'default_mode', testSeed: 1 },
    );
    expect(load('default_mode').settings.mode).toBe('vs_ai');
  });

  it('vs_ai: два human → ошибка', () => {
    expect(() =>
      createGame({
        mapId: 'generated',
        mode: 'vs_ai',
        heroes: [
          { heroId: 'eva', team: 'A', order: 1, control: 'human' },
          { heroId: 'dorothy', team: 'B', order: 2, control: 'human' },
        ],
      }),
    ).toThrow(/vs_ai/);
  });

  it('hotseat: ai слот → ошибка', () => {
    expect(() =>
      createGame({
        mapId: 'generated',
        mode: 'hotseat',
        heroes: validBody.heroes,
      }),
    ).toThrow(/hotseat/);
  });

  it('ffa: одинаковая team → ошибка', () => {
    expect(() =>
      createGame({
        mapId: 'generated',
        mode: 'hotseat',
        heroes: [
          { heroId: 'eva', team: 'A', order: 1, control: 'human' },
          { heroId: 'dorothy', team: 'A', order: 2, control: 'human' },
        ],
      }),
    ).toThrow(/FFA/);
  });

  it('невалидное тело → ошибка', () => {
    expect(() => createGame({ mapId: 'unknown', heroes: [] })).toThrow();
  });

  it('карта с клеткой без земли или с чужой землёй не берётся в партию', () => {
    maps.broken_missing = {
      id: 'broken_missing',
      name: 'Битая карта',
      nodes: [
        { id: 1, neighbors: [2], terrain: 'ice', heroStart: true, position: 1 },
        { id: 2, neighbors: [1], terrain: null },
      ],
      settings: { nodeSize: 120 },
    };
    maps.broken_unknown = {
      id: 'broken_unknown',
      name: 'Карта с чужой землёй',
      nodes: [
        { id: 1, neighbors: [2], terrain: 'ice', heroStart: true, position: 1 },
        { id: 2, neighbors: [1], terrain: ['ice', 'нет-такой'] },
      ],
      settings: { nodeSize: 120 },
    };
    try {
      expect(() => createGame({ ...validBody, mapId: 'broken_missing' })).toThrow(/нет земли/);
      expect(() => createGame({ ...validBody, mapId: 'broken_unknown' })).toThrow(
        /неизвестная земля/,
      );
    } finally {
      delete maps.broken_missing;
      delete maps.broken_unknown;
    }
  });

  it('shuffle детерминирован при одном seed', () => {
    createGame(validBody, { testId: 'shuffle_a', testSeed: 99 });
    createGame(validBody, { testId: 'shuffle_b', testSeed: 99 });
    const a = load('shuffle_a').players[0].hand.cards.map(c => c.id);
    const b = load('shuffle_b').players[0].hand.cards.map(c => c.id);
    expect(a).toEqual(b);
  });

  it('сид, размер поля и лимиты времени из лобби попадают в настройки партии', () => {
    const state = createGame(
      {
        ...validBody,
        seed: 777,
        cells: 36,
        actionLimit: 60,
        placementLimit: 120,
        mode: 'battle',
      },
      { testId: 'lobby_settings' },
    );
    expect(state.settings.seed).toBe(777);
    expect(state.settings.cells).toBe(36);
    expect(state.settings.actionLimit).toBe(60);
    expect(state.settings.placementLimit).toBe(120);
    // «Авто» — размер выбирает генератор по сиду, а лимитов нет: в настройках это null и два нуля.
    const auto = createGame({ ...validBody, mode: 'battle' }, { testId: 'lobby_auto', testSeed: 5 });
    expect(auto.settings.cells).toBeNull();
    expect(auto.settings.actionLimit).toBe(0);
    expect(auto.settings.placementLimit).toBe(0);
    expect(view(auto, 'eva').settings.actionLimit).toBe(0);
    expect(view(auto, 'eva').settings.placementLimit).toBe(0);
  });

  it('тот же сид из лобби даёт то же поле и тот же порядок карт', () => {
    const body = { ...validBody, seed: 4242, mode: 'battle' };
    const first = createGame(body, { testId: 'same_seed_a' });
    const second = createGame(body, { testId: 'same_seed_b' });
    expect(second.map.nodes.map(node => node.id)).toEqual(first.map.nodes.map(node => node.id));
    expect(second.players[0].hand.cards.map(card => card.id)).toEqual(
      first.players[0].hand.cards.map(card => card.id),
    );
  });

  it('сломанные сид, размер поля и лимиты времени → ошибка', () => {
    expect(() => createGame({ ...validBody, seed: -1 })).toThrow(/seed/);
    expect(() => createGame({ ...validBody, seed: 1.5 })).toThrow(/seed/);
    expect(() => createGame({ ...validBody, cells: 31 })).toThrow(/cells/);
    expect(() => createGame({ ...validBody, cells: 43 })).toThrow(/cells/);
    expect(() => createGame({ ...validBody, actionLimit: -5 })).toThrow(/actionLimit/);
    expect(() => createGame({ ...validBody, placementLimit: -5 })).toThrow(/placementLimit/);
  });

  /**
   * Имя игрока — настройка стола, а не имя героя (жалоба владельца: на карточке выходило
   * «Анубис / Анубис»). У места компьютера своего имени нет вовсе, даже если лобби его прислало.
   */
  it('имена мест из лобби попадают в партию, а имя героя игроком не становится', () => {
    const state = createGame(
      {
        mapId: 'generated',
        mode: 'vs_ai',
        heroes: [
          { heroId: 'eva', team: 'A', order: 1, control: 'human', name: '  Элизиф  ' },
          { heroId: 'anubis', team: 'B', order: 2, control: 'ai', name: 'Компьютер' },
        ],
      },
      { testId: 'seat_names', testSeed: 11 },
    );
    const eva = state.players.find(player => player.id === 'eva');
    const anubis = state.players.find(player => player.id === 'anubis');

    expect(eva.name).toBe('Элизиф');
    expect(anubis.name).toBe('');
    expect(view(state, 'eva').players.map(player => player.name)).toEqual(['Элизиф', '']);
    // Текстам для игрока место без имени называет себя героем
    expect(playerLabel(state, 'anubis')).toBe('Анубис');
    expect(playerLabel(state, 'eva')).toBe('Элизиф');
  });

  it('слишком длинное имя места → ошибка', () => {
    expect(() =>
      createGame({
        ...validBody,
        heroes: [
          { heroId: 'eva', team: 'A', order: 1, control: 'human', name: 'я'.repeat(25) },
          { heroId: 'dorothy', team: 'B', order: 2, control: 'ai' },
        ],
      }),
    ).toThrow(/name/);
  });

  it('sortPlayersByTeam: A,A,B,B → A,B,A,B', () => {
    const playerSlots = sortPlayersByTeam([
      { heroId: 'eva', team: 'A', order: 1, control: 'human' },
      { heroId: 'alice', team: 'A', order: 2, control: 'human' },
      { heroId: 'dorothy', team: 'B', order: 3, control: 'ai' },
      { heroId: 'gamma', team: 'B', order: 4, control: 'ai' },
    ]);
    expect(playerSlots.map(slot => slot.team)).toEqual(['A', 'B', 'A', 'B']);
    expect(playerSlots.map(slot => slot.heroId)).toEqual(['eva', 'dorothy', 'alice', 'gamma']);
    expect(playerSlots.map(slot => slot.order)).toEqual([1, 2, 3, 4]);
  });

  it('sortPlayersByTeam: уже чередуются — порядок внутри команд сохраняется', () => {
    const playerSlots = sortPlayersByTeam([
      { heroId: 'eva', team: 'A', order: 1, control: 'human' },
      { heroId: 'dorothy', team: 'B', order: 2, control: 'ai' },
      { heroId: 'alice', team: 'A', order: 3, control: 'human' },
      { heroId: 'gamma', team: 'B', order: 4, control: 'ai' },
    ]);
    expect(playerSlots.map(slot => slot.heroId)).toEqual(['eva', 'dorothy', 'alice', 'gamma']);
  });
});
