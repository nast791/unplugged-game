// @vitest-environment nuxt
import { mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';

/**
 * Свёрнутый вид партии («скрыть героев и руку») гасит полку героев и руку всегда, а полку расстановки
 * не гасит никогда: она живёт только в расстановке, и без неё бойцов некуда взять (правка владельца,
 * m01696 — полка помощников справа при свёрнутом виде остаётся).
 *
 * Экран партии — сама страница `app/pages/game.vue` (организма `GameScreen` больше нет), поэтому здесь
 * окружение Nuxt: страница ждёт `bootstrap` в своём `setup` (нужен `Suspense`), а `useRoute` и
 * автоимпорты берутся из приложения. Все панели и доска подменяются заглушками (важен только `v-if`),
 * состояние партии отдаёт мок `useGameSession`, часы и компьютер — заглушки.
 */
const panel = name => defineComponent({ setup: () => () => h('i', { 'data-panel': name }) });

vi.mock('~/svg/brand/logo.svg', () => ({ default: panel('logo') }));
vi.mock('~/components/molecules/game/heroes/PlacementTray.vue', () => ({
  default: panel('placement'),
}));
vi.mock('~/components/molecules/game/cards/DeckWindow.vue', () => ({ default: panel('deck') }));
vi.mock('~/components/molecules/game/cards/DiscardWindow.vue', () => ({
  default: panel('discard'),
}));
vi.mock('~/components/molecules/game/cards/HandWindow.vue', () => ({
  default: panel('hand-window'),
}));
vi.mock('~/components/organisms/game/Board.vue', () => ({ default: panel('board') }));
vi.mock('~/components/organisms/game/BattleWindow.vue', () => ({ default: panel('battle') }));
vi.mock('~/components/molecules/game/cards/ChoicePanel.vue', () => ({ default: panel('choice') }));
vi.mock('~/components/organisms/game/HintsWindow.vue', () => ({ default: panel('hints') }));
vi.mock('~/components/organisms/game/HandFan.vue', () => ({ default: panel('hand-fan') }));
vi.mock('~/components/organisms/game/HeroRail.vue', () => ({ default: panel('hero-rail') }));
// кнопка вида в `TopActions` переключает `compact` на странице — от неё зависит, что видно
vi.mock('~/components/organisms/game/TopActions.vue', () => ({
  default: defineComponent({
    name: 'TopActionsStub',
    emits: ['toggle-view'],
    setup: () => () => h('i', { 'data-panel': 'top-actions' }),
  }),
}));
vi.mock('~/components/organisms/modals/ConfirmModal.vue', () => ({ default: panel('confirm') }));
vi.mock('~/components/organisms/modals/GameMenu.vue', () => ({ default: panel('menu') }));
vi.mock('~/components/organisms/modals/HeroDetailsModal.vue', () => ({
  default: panel('details'),
}));
vi.mock('~/components/organisms/modals/ProfileModal.vue', () => ({ default: panel('profile') }));
vi.mock('~/components/atoms/APicture.vue', () => ({
  default: defineComponent({
    name: 'APicture',
    props: { src: { type: String, default: '' } },
    setup: props => () => h('picture', { 'data-picture': '' }, [h('img', { src: props.src })]),
  }),
}));
vi.mock('~/components/organisms/modals/SettingsModal.vue', () => ({ default: panel('settings') }));
// фон экрана — контент с сервера: в пробе список фонов приходит из контента, без запроса
vi.mock('~/composables/api/backgrounds.js', async () => {
  const { useBackgroundsMock } = await import('../../support/backgrounds-mock.js');
  return { useBackgrounds: useBackgroundsMock };
});
// окна итогов партии: их открывает `useGameOver` (сессия и профиль Nuxt), здесь важен только v-if
vi.mock('~/components/organisms/modals/DefeatModal.vue', () => ({ default: panel('defeat') }));
vi.mock('~/components/organisms/modals/GameOverModal.vue', () => ({ default: panel('gameover') }));
vi.mock('~/composables/game/useGameOver.js', async () => {
  const { computed: makeComputed, ref: makeRef } = await import('vue');
  return {
    WINDOWS: { defeat: 'defeat', defeatFinal: 'defeat-final', final: 'final' },
    ownerLabelOf: () => null,
    useGameOver: () => ({
      kind: makeRef(null),
      results: makeComputed(() => null),
      finalResults: makeComputed(() => null),
      myIds: makeComputed(() => []),
      mine: makeComputed(() => []),
      defeatHero: makeComputed(() => null),
      defeatReason: makeComputed(() => null),
      winner: makeComputed(() => null),
      canWatch: makeComputed(() => false),
      watchGame: () => {},
      close: () => {},
    }),
  };
});

// партия: страница читает её состояние целиком, а не через пропсы экрана
const placement = ref(false);

vi.mock('~/composables/game/useGameSession.js', async () => {
  const { computed: makeComputed, ref: makeRef } = await import('vue');
  return {
    useGameSession: () => ({
      view: makeRef({ settings: {}, round: 1 }),
      steps: makeRef(0),
      actingPlayerId: makeRef(null),
      isHumanSeat: () => false,
      resignByTimeout: () => {},
      isGameOver: makeRef(false),
      pending: makeRef(false),
      error: makeRef(null),
      hint: makeRef(null),
      isPlacement: placement,
      boardInteractive: makeRef(true),
      clearFighterSelection: () => {},
      myHeroes: makeRef([]),
      revealedCards: makeRef([]),
      showPickNumHero: makeRef(false),
      selectedNumHeroId: makeRef(null),
      onPickNumHero: () => {},
      onFighterClick: () => {},
      onCellClick: () => {},
    }),
  };
});

// партия в пробе не запрашивается: `bootstrap` сразу «готов», сети нет
vi.mock('~/composables/game/useGameView.js', async () => {
  const { ref: makeRef } = await import('vue');
  return {
    useGameView: () => ({ bootstrap: async () => {}, clear: () => {}, gameId: makeRef('') }),
  };
});

vi.mock('~/composables/game/useGameAi.js', async () => {
  const { ref: makeRef } = await import('vue');
  return { useGameAi: () => ({ aiThinking: makeRef(false) }) };
});

vi.mock('~/composables/game/useGameHint.js', async () => {
  const { computed: makeComputed } = await import('vue');
  return { useGameHint: () => ({ hint: makeComputed(() => null) }) };
});

// часы: нужны только поля, которые читает экран, — тикать в пробе нечему
vi.mock('~/composables/ui/useClock.js', async () => {
  const { computed: makeComputed, ref: makeRef } = await import('vue');
  const clock = () => ({
    elapsed: makeRef(0),
    expired: makeRef(false),
    label: makeComputed(() => '0:00'),
    start: () => {},
    stop: () => {},
    restart: () => {},
    reset: () => {},
  });
  return { useClock: () => clock(), ensureClock: () => {}, formatElapsed: () => '0:00' };
});

const { default: GamePage } = await import('../../../app/pages/game.vue');
const { useSettings } = await import('~/composables/ui/useSettings.js');
const { screenTone } = await import('~/composables/ui/useScreenTone.js');

const shown = (wrapper, name) => wrapper.find(`[data-panel="${name}"]`).exists();

// кнопка вида в `TopActions`: свёрнутый вид переключает сама страница
const toggleCompact = async wrapper => {
  wrapper.findComponent({ name: 'TopActionsStub' }).vm.$emit('toggle-view');
  await nextTick();
};

const mountScreen = async ({ compact = false, inPlacement = false } = {}) => {
  placement.value = inPlacement;
  const wrapper = await mountSuspended(GamePage, { route: '/game?gameId=1&playerId=1' });
  if (compact) await toggleCompact(wrapper);
  return wrapper;
};

describe('свёрнутый вид партии и полки', () => {
  it('в бою кнопка «скрыть героев и руку» убирает и полку героев, и руку', async () => {
    const wrapper = await mountScreen({ compact: true });

    expect(shown(wrapper, 'hero-rail')).toBe(false);
    expect(shown(wrapper, 'hand-fan')).toBe(false);
    expect(shown(wrapper, 'placement')).toBe(false);
  });

  it('в расстановке свёрнутый вид прячет гексы героев и руку, а полку помощников оставляет', async () => {
    const wrapper = await mountScreen({ compact: true, inPlacement: true });

    expect(shown(wrapper, 'hero-rail')).toBe(false);
    expect(shown(wrapper, 'hand-fan')).toBe(false);
    expect(shown(wrapper, 'placement')).toBe(true);
  });

  it('полный вид показывает полки и полку расстановки в расстановке', async () => {
    const wrapper = await mountScreen({ compact: false, inPlacement: true });

    expect(shown(wrapper, 'hero-rail')).toBe(true);
    expect(shown(wrapper, 'hand-fan')).toBe(true);
    expect(shown(wrapper, 'placement')).toBe(true);
  });

  it('полки расстановки нет после неё, даже в полном виде', async () => {
    const wrapper = await mountScreen({ compact: false, inPlacement: false });

    expect(shown(wrapper, 'hero-rail')).toBe(true);
    expect(shown(wrapper, 'placement')).toBe(false);
  });
});

describe('фон экрана из настроек', () => {
  beforeEach(() => useSettings().reset());

  it('по умолчанию стоит фон из контента, его тон красит обводки', async () => {
    const wrapper = await mountScreen();

    expect(wrapper.find('[data-picture] img').attributes('src')).toContain(
      '/api/content/backgrounds/images/screen-dark.webp',
    );
    expect(screenTone.value).toBe('dark');
  });

  it('выбор в настройках меняет картинку и тон без перезагрузки', async () => {
    const wrapper = await mountScreen();

    useSettings().setBackground('light');
    await nextTick();

    expect(wrapper.find('[data-picture] img').attributes('src')).toContain(
      '/api/content/backgrounds/images/screen-light.webp',
    );
    expect(screenTone.value).toBe('light');
  });
});
