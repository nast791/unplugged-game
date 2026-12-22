// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { computed, nextTick, ref } from 'vue';

/**
 * «Тыгыдык в три ночи» в настоящем клиенте: партия идёт через `useGameSession` (та же проекция, что на
 * экране), а ход — теми же вызовами, что делает доска (клик по карте, по бойцу, по клетке).
 *
 * Замечание владельца: «нет подсветки клеток с врагами, не могу пройти через них, и пропало поклеточное
 * перемещение». Здесь проверяется вся цепочка: карта открывает пошаговое перемещение сквозь врагов,
 * после клика по Еве клетка противника подсвечена, шаг на неё накладывает Ослепление, а уйти с занятой
 * клетки можно только следующим шагом — иначе эффект не закрыть.
 */
vi.mock('~/composables/game/useGameView.js', async importOriginal => {
  const original = await importOriginal();
  const vue = await import('vue');
  const { runAction } = await import('#shared/publicApi.js');
  const { view: projectView } = await import('../../server/party.js');

  const hostState = vue.ref(null);
  const playerId = vue.ref(null);
  const gameId = vue.ref(null);
  const steps = vue.ref(0);
  const selectedFighterId = vue.ref(null);
  const view = vue.ref(null);
  let raw = null;

  const project = () => {
    view.value = original.adaptPartyView(projectView(raw, playerId.value));
    return view.value;
  };

  const api = {
    hostState,
    gameId,
    playerId,
    steps,
    selectedFighterId,
    view: vue.computed(() => view.value),
    sendAction: async action => {
      const payload = { ...action, playerId: String(action.playerId ?? playerId.value) };
      raw = runAction(raw, payload);
      hostState.value = raw;
      steps.value += 1;
      return project();
    },
    refresh: async () => project(),
    bootstrap: async () => view.value,
    seed: () => {},
    seedView: () => view.value,
    clear: () => {},
    discard: () => {},
    __start: (host, asPlayerId) => {
      raw = JSON.parse(JSON.stringify(host));
      hostState.value = raw;
      gameId.value = String(host.id);
      playerId.value = String(asPlayerId);
      project();
    },
  };

  return { ...original, useGameView: () => api };
});

vi.mock('~/composables/ui/useProfile.js', async () => {
  const vue = await import('vue');
  return { useProfile: () => ({ nick: vue.computed(() => 'Игрок') }) };
});

globalThis.computed = computed;
globalThis.ref = ref;

const { createGame } = await import('../../server/create.js');
const { load, save } = await import('../../server/party.js');
const evaCards = (await import('../../server/content/heroes/eva/cards.js')).default;
const { useGameSession } = await import('~/composables/game/useGameSession.js');
const { useGameView } = await import('~/composables/game/useGameView.js');

const PARTY = 'tygyk_client';
const CARD = 'eva_11';

/**
 * Партия за Еву на своём ходу: она стоит в начале цепочки клеток a—b—c, боец Анубиса — на b.
 * Карта «Тыгыдык» уже в руке, действий два.
 */
const setup = () => {
  createGame(
    {
      mapId: 'generated',
      mode: 'table',
      heroes: [
        { heroId: 'eva', team: 'A', order: 1, control: 'human', name: 'Игрок' },
        { heroId: 'anubis', team: 'B', order: 2, control: 'human', name: 'Игрок' },
      ],
    },
    { testId: PARTY, testSeed: 7 },
  );

  const state = load(PARTY);
  const evaPlayer = state.players.find(player => String(player.heroId) === 'eva');
  const foePlayer = state.players.find(player => String(player.heroId) === 'anubis');
  const byId = new Map(state.map.nodes.map(node => [String(node.id), node]));
  const start = state.map.nodes.find(node =>
    (node.neighbors ?? []).some(next => {
      const mid = byId.get(String(next));
      return (mid?.neighbors ?? []).some(far => String(far) !== String(node.id));
    }),
  );
  const mid = byId.get(String(start.neighbors[0]));
  const far = (mid.neighbors ?? []).map(String).find(cell => cell !== String(start.id));

  state.hook = 'turn';
  state._enteredHooks = { gameStart: true, turn: true };
  state.turn = { playerId: String(evaPlayer.id), index: 5, actionsLeft: 2, round: 1 };
  for (const player of state.players) {
    player.placementReady = true;
    for (const fighter of player.fighters ?? []) fighter.currentPosition = null;
  }
  evaPlayer.fighters[0].currentPosition = start.id;
  foePlayer.fighters[0].currentPosition = mid.id;
  evaPlayer.hand.cards = [
    { ...structuredClone(evaCards.find(card => card.id === CARD)), instanceId: `${CARD}_1` },
  ];

  save(state);
  return {
    evaId: String(evaPlayer.id),
    start: String(start.id),
    mid: String(mid.id),
    far: String(far),
    foeId: String(foePlayer.fighters[0].id),
  };
};

const fighterOf = (session, id) =>
  (session.view.value.players ?? [])
    .flatMap(player => player.fighters ?? [])
    .find(fighter => String(fighter.id) === String(id));

describe('«Тыгыдык в три ночи» в клиенте', () => {
  it('проходит сквозь врага по клеткам: подсветка, шаг, Ослепление, выход с занятой клетки', async () => {
    const { evaId, mid, far, foeId } = setup();
    useGameView().__start(load(PARTY), evaId);
    const session = useGameSession();
    await nextTick();

    const card = session.myHand.value.find(entry => entry.id === CARD);
    expect(session.isCardPlayable(card)).toBe(true);

    await session.onCardClick(card);
    await nextTick();

    // карта открыла окно эффекта с одним бойцом: Ева выбрана сама, её клетки подсвечены сразу
    expect(session.ui.value?.phase).toBe('movement');
    expect(session.view.value?.movement?.throughEnemies).toBe(true);
    expect(session.view.value?.movement?.stepwise).toBe(true);
    expect(session.selectedFighterId.value).toBe('eva');
    expect(session.highlightedCellIds.value).toContain(mid);
    expect(session.ui.value?.hint).toContain('сквозь бойцов противника');

    await session.onCellClick(mid);
    await nextTick();

    expect(String(fighterOf(session, 'eva')?.currentPosition)).toBe(mid);
    expect(fighterOf(session, foeId)?.statuses?.blinded?.until).toBe('sourceTurnEnd');

    // с клетки врага обязательно уйти: иначе «Закончить эффект» закрыто
    expect(session.okControl.value?.enabled).toBe(false);

    await session.onCellClick(far);
    await nextTick();

    expect(String(fighterOf(session, 'eva')?.currentPosition)).toBe(far);
    expect(session.okControl.value?.label).toBe('Закончить эффект');
    expect(session.okControl.value?.enabled).toBe(true);

    await session.onFinishAction();
    await nextTick();

    // эффект закрыт — подсветки бойца и клеток погасли
    expect(session.selectedFighterId.value).toBe(null);
    expect(session.highlightedCellIds.value).toEqual([]);
  });
});
