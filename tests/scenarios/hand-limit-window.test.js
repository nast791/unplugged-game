// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, ref } from 'vue';

/**
 * Переполненная рука в настоящем клиенте: партия идёт через `useGameSession` (та же проекция, что на
 * экране), окно руки смонтировано как на экране партии.
 *
 * Ход не закрывается, пока карт больше лимита (`shared/phases/handLimit.js`), поэтому окно руки
 * открывается само, внизу называет героя и судьбу карты — как окно свойства «сбросьте карту из своей
 * руки». Выбор копится в окне, отправляется кнопкой «Подтвердить», а карты на экране в это время
 * не кликаются.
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

// Кнопка окна тянет конфиг приложения (`useUI` → `useAppConfig`), которого в тесте нет.
vi.mock('~/composables/ui/useUI', async importOriginal => {
  const actual = await importOriginal();
  const vue = await import('vue');
  return { ...actual, useUI: () => ({ styles: vue.computed(() => ({})) }) };
});

// Окно-рамка: проверяем подпись окна и подвал, вид рамки рисует `CardsWindow`.
vi.mock('~/components/molecules/game/cards/CardsWindow.vue', async () => {
  const vue = await import('vue');
  return {
    default: vue.defineComponent({
      name: 'CardsWindow',
      props: { title: { type: String, default: '' }, status: { type: String, default: '' } },
      setup(props, { slots }) {
        return () =>
          vue.h('div', { 'data-pile-window': props.title }, [
            slots.default?.(),
            props.status ? vue.h('span', props.status) : null,
            slots.footer?.(),
          ]);
      },
    }),
  };
});

vi.mock('~/components/molecules/game/cards/Card.vue', async () => {
  const vue = await import('vue');
  return {
    default: vue.defineComponent({
      name: 'Card',
      props: { card: { type: Object, required: true } },
      setup(props) {
        return () =>
          vue.h('div', { 'data-card': String(props.card?.instanceId ?? props.card?.id ?? '') });
      },
    }),
  };
});

globalThis.computed = computed;
globalThis.ref = ref;

const { createGame } = await import('../../server/create.js');
const { load, remove, save } = await import('../../server/party.js');
const { rules } = await import('#shared/constants/rules.js');
const { getModalPayload, isModalOpen } = await import('~/composables/ui/useModal.js');
const { useGameSession } = await import('~/composables/game/useGameSession.js');
const { useGameView } = await import('~/composables/game/useGameView.js');
const HandWindow = (await import('~/components/molecules/game/cards/HandWindow.vue')).default;

const PARTY = 'hand_limit_window';

/** Партия за Еву: её ход, действий не осталось, в руке на две карты больше лимита. */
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
  const eva = state.players.find(player => String(player.heroId) === 'eva');
  state.hook = 'turn';
  state._enteredHooks = { gameStart: true, turn: true };
  state.turn = { playerId: String(eva.id), index: 5, actionsLeft: 0, round: 1 };
  for (const player of state.players) {
    player.placementReady = true;
    for (const fighter of player.fighters ?? []) fighter.currentPosition = null;
  }
  eva.hand.cards = Array.from({ length: rules.maxHandSize + 2 }, (_, index) => ({
    id: `over${index}`,
    instanceId: `over${index}_0`,
    title: `Карта ${index}`,
    type: 'effect',
    value: 0,
    bonus: 1,
  }));

  save(state);
  return { evaId: String(eva.id) };
};

let mountedSession = null;

const mountWindow = async () => {
  const Host = defineComponent({
    name: 'HandWindowHost',
    setup() {
      mountedSession = useGameSession();
      return () => h(HandWindow);
    },
  });
  const wrapper = mount(Host);
  await nextTick();
  return wrapper;
};

afterEach(() => remove(PARTY));

describe('переполненная рука в клиенте', () => {
  it('окно руки открывается само, копит выбор двух карт и сбрасывает их по «Подтвердить»', async () => {
    const { evaId } = setup();
    useGameView().__start(load(PARTY), evaId);
    const wrapper = await mountWindow();
    const session = mountedSession;

    // фаза держит ход, окно открылось само и показывает свою руку
    expect(isModalOpen('hand')).toBe(true);
    expect(String(getModalPayload('hand')?.playerId)).toBe(evaId);
    expect(wrapper.find('[data-pile-window]').attributes('data-pile-window')).toContain(
      'Рука: Ева',
    );
    expect(wrapper.text()).toContain('выбирает карту из руки');
    expect(wrapper.text()).toContain('она уйдёт в свой сброс');
    expect(wrapper.find('[data-hand-choice-ok]').exists()).toBe(true);
    expect(wrapper.find('[data-hand-choice-ok]').attributes('disabled')).toBeDefined();
    expect(wrapper.findAll('[data-hand-choice]')).toHaveLength(rules.maxHandSize + 2);
    // рука на экране в это время не кликается
    expect(session.isCardPlayable(session.myHand.value[0])).toBe(false);

    const confirm = () => wrapper.find('[data-hand-choice-ok]');
    const host = () => useGameView().hostState.value;
    const evaHand = () => host().players.find(player => String(player.id) === evaId).hand.cards;

    await wrapper.findAll('[data-hand-choice]')[0].trigger('click');
    await nextTick();

    // карта только отмечена: рука ещё не изменилась, окно осталось
    expect(evaHand()).toHaveLength(rules.maxHandSize + 2);
    expect(isModalOpen('hand')).toBe(true);
    expect(confirm().attributes('disabled')).toBeDefined();

    await wrapper.findAll('[data-hand-choice]')[1].trigger('click');
    await nextTick();
    expect(confirm().attributes('disabled')).toBeUndefined();

    await confirm().trigger('click');
    await flushPromises();
    await nextTick();

    // рука влезла в лимит — ход пошёл дальше, окно закрылось само
    expect(evaHand()).toHaveLength(rules.maxHandSize);
    expect(String(host().turn.playerId)).not.toBe(evaId);
    expect(isModalOpen('hand')).toBe(false);
  });
});
