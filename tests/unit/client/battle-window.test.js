// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computed,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';

/**
 * Окно битвы — окно с **своим законом открытия и закрытия**: пока битва идёт, оно на экране у её
 * участников, и убрать его нечем (ни кнопки, ни клика мимо, ни `Esc`) — открывается оно само.
 * После расчётов окно **остаётся** с итогом, и убирает его игрок: кнопка «Закрыть» в окне или
 * любое действие вне окна; та же битва сама уже не возвращается.
 * Остальным окно тоже показывается — читать про раскрытые карты больше негде (решение владельца:
 * бой ботов мелькал, прочитать было нельзя), — но «Закрыть» есть только у участника: у зрителя окно
 * снимается само, когда компьютер закрывает бой.
 *
 * Здесь же стерегутся три алгоритма окна:
 * 1) **лента шагов играется с паузами** — битва движок разыгрывает целиком внутри одного действия,
 *    поэтому окно доигрывает готовую очередь: шаг за шагом, урон последним и дольше;
 * 2) **окно сворачивается само**, когда свойство карты просит выбрать цель или карту, и разворачивается,
 *    когда выбор сделан (клик по миниатюре разворачивает его и посреди выбора);
 * 3) **размер и место** — минимум, предел экрана, перетаскивание за шапку и стрелки с клавиатуры.
 *
 * `BattleWindow.vue` — SFC приложения: `ref`/`computed`/`watch`/`onBeforeUnmount` приходят автоимпортами
 * Nuxt, в тесте кладём их в `globalThis` до импорта компонента (так же, как `hints-window.test.js`).
 */
globalThis.ref = ref;
globalThis.computed = computed;
globalThis.watch = watch;
globalThis.onMounted = onMounted;
globalThis.onBeforeUnmount = onBeforeUnmount;

vi.mock('~/composables/api/statuses.js', async () => {
  const { useStatusesMock } = await import('../../support/statuses-mock.js');
  return { useStatuses: useStatusesMock };
});

/** Состояние партии окно читает из сессии: в тесте оно своё, вместе с ним проверяются подписи и числа. */
vi.mock('~/composables/game/useGameSession.js', async () => {
  const { computed, ref } = await import('vue');
  const session = {
    combat: ref(null),
    players: ref([]),
    you: ref('p1'),
    lastCombat: ref(null),
    lastSkill: ref(null),
    targeting: ref(null),
    movement: ref(null),
    askingCard: ref(null),
    steps: ref(0),
    okControl: ref({ visible: false, enabled: false, label: null }),
    pending: ref(false),
    isGameOver: ref(false),
    choicePicked: ref([]),
    choiceComplete: ref(false),
    awaitingBattleClose: ref(false),
    onCloseBattle: vi.fn(),
    onFinishAction: vi.fn(),
    isBattleParticipant: id => {
      const current = session.combat.value;
      if (!current || id == null) return false;
      return [current.attackerPlayerId, current.defenderPlayerId].some(
        entry => entry != null && String(entry) === String(id),
      );
    },
  };
  session.asking = computed(() => session.targeting.value ?? session.movement.value ?? null);
  return { useGameSession: () => session, session };
});

// Тултип — своя обвязка reka-ui: окну от него нужен только текст подсказки (как в `piles.test.js`).
vi.mock('~/components/atoms/ATooltip.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'ATooltip',
      props: { text: { type: String, default: '' } },
      setup(props, { slots }) {
        return () => h('div', { 'data-tooltip': props.text }, slots.default?.());
      },
    }),
  };
});

vi.mock('~/components/atoms/AScroll.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'AScroll',
      setup(_props, { slots }) {
        return () => h('div', slots.default?.());
      },
    }),
  };
});

vi.mock('~/components/atoms/AButton.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'AButton',
      props: { disabled: { type: Boolean, default: false } },
      setup(props, { slots }) {
        return () => h('button', { type: 'button', disabled: props.disabled }, slots.default?.());
      },
    }),
  };
});

/**
 * Гекс бойца — атом формы: `useUI` тянет за собой `#app`, поэтому атом подменяется. В тесте окна
 * важно, что портрет попал в гекс, а не как рисуется рамка.
 */
vi.mock('~/components/atoms/AHexagon.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'AHexagon',
      setup(_, { slots }) {
        return () => h('span', { 'data-hex': '' }, slots.default?.());
      },
    }),
  };
});

/**
 * Карта боя — своя молекула с картинкой и скроллом: в тесте окна важно, что она получила карту,
 * подсвеченный момент и живое число, а не как она выглядит внутри.
 */
vi.mock('~/components/molecules/game/cards/Card.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'Card',
      props: {
        card: { type: Object, required: true },
        highlight: { type: Array, default: () => [] },
        value: { type: Number, default: null },
        valueChanged: { type: Boolean, default: false },
      },
      setup(props) {
        return () =>
          h(
            'div',
            {
              'data-card': props.card.title,
              'data-highlight': props.highlight.join(','),
              'data-value': props.value == null ? '' : String(props.value),
              'data-value-changed': props.valueChanged ? 'true' : 'false',
            },
            [props.card.title, ' ', props.card.text],
          );
      },
    }),
  };
});

/**
 * Рубашка колоды — та же молекула картинки: в тесте окна важно, что она получила адрес,
 * а не как рисует провайдер картинок.
 */
vi.mock('~/components/atoms/APicture.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'APicture',
      props: { src: { type: String, default: '' }, alt: { type: String, default: '' } },
      setup(props) {
        return () => h('img', { 'data-picture': props.src, 'src': props.src, 'alt': props.alt });
      },
    }),
  };
});

/** Рубашка колоды приезжает из пака героя: тесту хватает одного пака с рубашкой. */
vi.mock('~/composables/api/heroes.js', async () => ({
  useHeroPacks: () => ({
    heroPack: id => (String(id) === 'dorothy' ? { cardBack: '/images/card-back.webp' } : null),
  }),
}));

const IconStub = defineComponent({
  name: 'NuxtIcon',
  props: { name: { type: String, default: '' } },
  setup(props) {
    return () => h('i', { 'data-icon': props.name });
  },
});

const { session } = await import('~/composables/game/useGameSession.js');
const { TOOLTIPS } = await import('../../../app/constants/tooltips.js');
const { ANIMATION_DURATIONS } = await import('../../../app/constants/animation.js');
const { TIMEOUTS } = await import('../../../shared/constants/tuning.js');
const { BATTLE_MIN_SIZE, battleResultShown } =
  await import('../../../app/composables/game/useBattleView.js');
const { useSettings } = await import('../../../app/composables/ui/useSettings.js');
const { default: BattleWindow } =
  await import('../../../app/components/organisms/game/BattleWindow.vue');

/** Битва на стадии защиты: атакующий известен, защитник ещё думает. */
const combatFixture = () => ({
  stage: 'defense',
  attackerPlayerId: 'p1',
  defenderPlayerId: 'p2',
  attackerFighterId: 'f1',
  targetFighterId: 'f2',
  attackCard: {
    id: 'a1',
    title: 'Слепая ярость',
    type: 'attack',
    value: 4,
    bonus: 1,
    quantity: 2,
    text: 'ВО ВРЕМЯ БИТВЫ: значение карты +1. ПОСЛЕ БИТВЫ: нанесите 1 урон помощнику.',
  },
  defenseCard: null,
  attackValue: 4,
  defenseValue: 0,
  effects: [
    {
      order: 1,
      moment: 'immediately',
      side: 'attacker',
      cardId: 'a1',
      playerId: 'p1',
      status: 'applied',
    },
  ],
});

const playersFixture = () => [
  {
    id: 'p1',
    name: 'Элизиф',
    control: 'human',
    color: '#22d3ee',
    heroId: 'dorothy',
    fighters: [
      { id: 'f1', name: 'Амат', type: 'hero', currentHp: 9, startHp: 12, currentPosition: 'c1' },
    ],
  },
  {
    id: 'p2',
    name: '',
    control: 'ai',
    color: '#ff7f50',
    heroId: 'ifrit',
    fighters: [
      {
        id: 'f2',
        name: 'Тото',
        type: 'assistant',
        currentHp: 4,
        startHp: 4,
        currentPosition: 'c2',
      },
    ],
  },
];

/** Запас до края экрана, тот же, что в компоненте: окно не растягивается в самый край. */
const SCREEN_MARGIN = 24;

/**
 * Оба участника битвы выбыли: павшие герои лежат в `lost` (с поля они снимаются), а третий игрок
 * за столом жив — партия идёт дальше.
 */
const bothFallenFixture = ({ attackerAlive = false } = {}) => [
  {
    id: 'p1',
    name: 'Элизиф',
    control: 'human',
    color: '#22d3ee',
    heroId: 'dorothy',
    fighters: attackerAlive
      ? [{ id: 'f1', name: 'Амат', type: 'hero', currentHp: 2, startHp: 12, currentPosition: 'c1' }]
      : [],
    lost: attackerAlive
      ? []
      : [{ id: 'f1', name: 'Амат', type: 'hero', currentHp: 0, startHp: 12, outSeq: 7 }],
  },
  {
    id: 'p2',
    name: 'Гость',
    control: 'human',
    color: '#ff7f50',
    heroId: 'ifrit',
    fighters: [],
    lost: [{ id: 'f2', name: 'Тото', type: 'hero', currentHp: 0, startHp: 12, outSeq: 6 }],
  },
  {
    id: 'p3',
    name: 'Третий',
    control: 'human',
    color: '#a3e635',
    heroId: 'medusa',
    fighters: [
      { id: 'f3', name: 'Медуза', type: 'hero', currentHp: 10, startHp: 12, currentPosition: 'c3' },
    ],
  },
];

/**
 * Стол «один аккаунт против компьютеров»: два героя человека названы одним именем места — это один
 * игрок, а бой идёт между двумя компьютерами.
 */
const accountFixture = () => [
  {
    id: 'p1',
    name: 'Хозяйка',
    control: 'human',
    color: '#22d3ee',
    heroId: 'dorothy',
    fighters: [
      { id: 'f1', name: 'Амат', type: 'hero', currentHp: 9, startHp: 12, currentPosition: 'c1' },
    ],
  },
  {
    id: 'p4',
    name: 'Хозяйка',
    control: 'human',
    color: '#a3e635',
    heroId: 'medusa',
    fighters: [
      { id: 'f4', name: 'Медуза', type: 'hero', currentHp: 10, startHp: 12, currentPosition: 'c4' },
    ],
  },
  {
    id: 'p2',
    name: '',
    control: 'ai',
    color: '#ff7f50',
    heroId: 'ifrit',
    fighters: [
      {
        id: 'f2',
        name: 'Тото',
        type: 'assistant',
        currentHp: 6,
        startHp: 6,
        currentPosition: 'c2',
      },
    ],
  },
  {
    id: 'p3',
    name: '',
    control: 'ai',
    color: '#f472b6',
    heroId: 'snow-queen',
    fighters: [
      {
        id: 'f3',
        name: 'Пепельный дух',
        type: 'hero',
        currentHp: 1,
        startHp: 12,
        currentPosition: 'c3',
      },
    ],
  },
];

/** Бой двух компьютеров: Тото бьёт Пепельного духа. */
const botsBattleFixture = () => ({
  stage: 'defense',
  attackerPlayerId: 'p2',
  defenderPlayerId: 'p3',
  attackerFighterId: 'f2',
  targetFighterId: 'f3',
  attackCard: {
    id: 'a2',
    title: 'Ловкость рук',
    type: 'attack',
    value: 3,
    bonus: 0,
    text: 'МГНОВЕННО: свойства карты оппонента в этой битве не действуют.',
  },
  defenseCard: null,
  attackValue: 3,
  defenseValue: 0,
  effects: [],
});

/** Тот же бой рассчитан: защита сильнее, урона нет — итог ждёт «Закрыть». */
const botsBattleRecord = () => ({
  attackerPlayerId: 'p2',
  defenderPlayerId: 'p3',
  attackerFighterId: 'f2',
  targetFighterId: 'f3',
  attackValue: 3,
  defenseValue: 4,
  combatDamage: 0,
  winner: 'defender',
  attackCardId: 'a2',
  defenseCardId: 'd2',
  effects: [],
});

const openBattle = () => {
  session.combat.value = combatFixture();
  session.players.value = playersFixture();
};

const mountWindow = () => mount(BattleWindow, { global: { stubs: { NuxtIcon: IconStub } } });

/** Запись закрытого боя: ключи карт без самих карт — вскрытие находит их в сбросе. */
const finishedRecord = () => ({
  attackerPlayerId: 'p1',
  defenderPlayerId: 'p2',
  attackerFighterId: 'f1',
  targetFighterId: 'f2',
  attackValue: 5,
  defenseValue: 2,
  combatDamage: 3,
  winner: 'attacker',
  attackCardId: 'a1',
  defenseCardId: 'd1',
  effects: [
    { order: 1, moment: 'immediately', side: 'defender', cardId: 'd1', status: 'applied' },
    { order: 2, moment: 'duringCombat', side: 'attacker', cardId: 'a1', status: 'applied' },
  ],
});

/** Бой закрылся: карты ушли в сброс, урон посчитан — окно доигрывает ленту и гаснет само. */
const finishBattle = async (extra = {}) => {
  session.combat.value = null;
  // сброс пополняется тем же действием, что закрыло бой: в снимке боя этих карт ещё нет
  session.players.value[0].discard = [
    {
      id: 'a1',
      instanceId: 'a1',
      title: 'Слепая ярость',
      type: 'attack',
      value: 4,
      text: 'ВО ВРЕМЯ БИТВЫ: +1',
    },
  ];
  session.players.value[1].discard = [
    { id: 'd1', instanceId: 'd1', title: 'Клёпка', type: 'defense', value: 2, text: '' },
  ];
  session.lastCombat.value = { ...finishedRecord(), ...extra };
  await nextTick();
};

beforeEach(() => {
  // подделываем только таймеры ленты: `requestAnimationFrame` нужен живым (перетаскивание пишет в кадре)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  // скорость анимации — настройка приложения: каждый тест начинает со «средней»
  useSettings().reset();
  session.combat.value = null;
  session.players.value = [];
  session.you.value = 'p1';
  session.lastCombat.value = null;
  session.targeting.value = null;
  session.movement.value = null;
  session.askingCard.value = null;
  session.steps.value = 0;
  session.okControl.value = { visible: false, enabled: false, label: null };
  session.pending.value = false;
  session.awaitingBattleClose.value = false;
  session.onFinishAction.mockClear();
  session.onCloseBattle.mockClear();
  battleResultShown().value = false;
});

afterEach(() => {
  vi.useRealTimers();
});

/** Размер окна на момент захвата: `happy-dom` сам размеров не считает, поэтому рамку задаём руками. */
const stubFrame = (wrapper, box = { left: 120, top: 90, width: 640, height: 500 }) => {
  const element = wrapper.find('section').element;
  element.getBoundingClientRect = () => ({
    ...box,
    x: box.left,
    y: box.top,
    right: box.left + box.width,
    bottom: box.top + box.height,
  });
};

/** Событие указателя с координатами: готовому событию happy-dom `clientX` не присвоить. */
const pointerEvent = (type, { clientX = 0, clientY = 0, pointerId = 1, button = 0 } = {}) => {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, 'clientX', { value: clientX });
  Object.defineProperty(event, 'clientY', { value: clientY });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  Object.defineProperty(event, 'button', { value: button });
  return event;
};

const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));

const drag = async (element, from, to) => {
  element.dispatchEvent(pointerEvent('pointerdown', from));
  await nextTick();
  document.dispatchEvent(pointerEvent('pointermove', to));
  await nextFrame();
  await nextTick();
  document.dispatchEvent(pointerEvent('pointerup', to));
  await nextTick();
};

const resize = async (wrapper, from, to) => {
  const handle = wrapper.find('[data-battle-resize]');
  handle.element.dispatchEvent(pointerEvent('pointerdown', from));
  await nextTick();
  document.dispatchEvent(pointerEvent('pointermove', to));
  await nextTick();
  document.dispatchEvent(pointerEvent('pointerup', to));
  await nextTick();
};

const styleOf = wrapper => {
  const style = wrapper.find('section').attributes('style') ?? '';
  const read = name => Number(new RegExp(`${name}:\\s*(-?[\\d.]+)px`).exec(style)?.[1]);
  return { left: read('left'), top: read('top'), width: read('width'), height: read('height') };
};

/** Пауза ленты: прокручиваем таймеры и даём Vue перерисоваться. */
const passTime = async ms => {
  vi.advanceTimersByTime(ms);
  await nextTick();
};

describe('окно битвы: кому оно открыто', () => {
  it('без битвы окна нет вовсе', () => {
    const wrapper = mountWindow();

    expect(wrapper.find('section').exists()).toBe(false);
    expect(wrapper.html()).toBe('<!--v-if-->');
  });

  it('окно видят все, кто смотрит партию, а «Закрыть» есть только у участника', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);

    // третий игрок смотрит на ту же битву: окно есть (карты после вскрытия открыты всем), кнопки нет
    session.you.value = 'p3';
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(false);

    // а участник со своей стороны закрывает бой кнопкой
    session.you.value = 'p2';
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
  });

  it('третьему игроку итог боя показывают, а снимает его таймер: кнопки «Закрыть» у зрителя нет', async () => {
    openBattle();
    const wrapper = mountWindow();
    session.you.value = 'p3';
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);

    // бой рассчитан: окно доигрывает ленту и остаётся с итогом — карты и свойства зрителю видны
    await finishBattle();
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
    expect(wrapper.find(`[data-battle-skip]`).exists()).toBe(true);

    await wrapper.find('[data-battle-skip]').trigger('click');
    expect(wrapper.find('[data-battle-done]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Слепая ярость');
    expect(wrapper.find('[data-battle-close]').exists()).toBe(false);

    // закрывать чужой итог нечем: окно снимает таймер, и ход идёт дальше
    await passTime(TIMEOUTS.botBattleRead + 1000);
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);
    expect(session.onCloseBattle).not.toHaveBeenCalled();
  });

  it('итог, ждущий «Закрыть», показывается и без живой битвы: страницу перезагрузили посреди итога', async () => {
    session.players.value = playersFixture();
    // страница поднялась уже после боя: снимка «до действия» у окна нет, есть только состояние партии
    const wrapper = mountWindow();
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);

    session.awaitingBattleClose.value = {
      playerId: 'p1',
      attackerPlayerId: 'p1',
      defenderPlayerId: 'p2',
    };
    session.lastCombat.value = {
      ...finishedRecord(),
      // запись боя несёт сами карты: снимка «до действия» после перезагрузки нет
      attackCard: {
        id: 'a1',
        instanceId: 'a1',
        title: 'Слепая ярость',
        type: 'attack',
        value: 4,
        text: '',
      },
      defenseCard: {
        id: 'd1',
        instanceId: 'd1',
        title: 'Клёпка',
        type: 'defense',
        value: 2,
        text: '',
      },
    };
    await nextTick();

    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
    await wrapper.find('[data-battle-skip]').trigger('click');
    expect(wrapper.text()).toContain('Слепая ярость');

    // у участника кнопка есть, и она закрывает бой в движке: иначе ход стоял бы навсегда
    await wrapper.find('[data-battle-close]').trigger('click');
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);
    expect(session.onCloseBattle).toHaveBeenCalled();
  });

  it('бой ждёт «Закрыть», а записи боя нет: окно показать не из чего — клиент закрывает бой сам', async () => {
    session.players.value = playersFixture();
    const wrapper = mountWindow();
    await nextTick();

    // так остались партии, сыгранные до правки `SET_ACTIONS { to }`: `awaitingBattleClose` есть,
    // `lastCombat` нет — окна нет и закрыть бой нечем, ход висел навсегда
    session.awaitingBattleClose.value = {
      playerId: 'p1',
      attackerPlayerId: 'p1',
      defenderPlayerId: 'p2',
    };
    await nextTick();

    expect(session.onCloseBattle).toHaveBeenCalled();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);
  });

  it('пока защитник не выбран, окна нет: игрок ещё выбирает бойцов по доске, а окно закрыло бы её', async () => {
    session.combat.value = {
      ...combatFixture(),
      stage: 'target',
      attackerFighterId: 'f1',
      defenderPlayerId: null,
      targetFighterId: null,
    };
    session.players.value = playersFixture();
    const wrapper = mountWindow();
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);

    // защитника выбрали — окно открывается само
    session.combat.value = {
      ...session.combat.value,
      defenderPlayerId: 'p2',
      targetFighterId: 'f2',
      stage: 'defense',
    };
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
  });

  it('пока битва идёт, закрыть окно нечем: кнопки закрытия нет, Esc и клик его не прячут', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    const labels = wrapper.findAll('button').map(button => button.attributes('aria-label'));
    expect(labels).toEqual([TOOLTIPS.battle.minimize()]);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(false);

    await wrapper.find('section').trigger('keydown', { key: 'Escape' });
    await wrapper.find('[data-battle-body]').trigger('click');
    document.body.dispatchEvent(pointerEvent('pointerdown'));
    await nextTick();
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
  });
});

describe('окно битвы: стороны и карты', () => {
  it('атака слева, защита справа: карта атакующего и пустой слот защиты', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    const sides = wrapper.findAll('[data-battle-side]');
    expect(sides.map(side => side.attributes('data-side'))).toEqual(['attacker', 'defender']);
    // карта атакующего на месте, число живое
    const attacker = wrapper.find('[data-side="attacker"]');
    expect(attacker.find('[data-card]').attributes('data-card')).toBe('Слепая ярость');
    expect(attacker.find('[data-card]').attributes('data-value')).toBe('4');
    // защитник ещё не выложил карту — видит пустой слот, а не карту
    const defender = wrapper.find('[data-side="defender"]');
    expect(defender.text()).toContain('Ждём карту защиты');
    expect(defender.find('[data-card]').exists()).toBe(false);
  });

  it('боец над картой: имя, здоровье и чей он игрок; у компьютера — «Компьютер»', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    const attacker = wrapper.find('[data-side="attacker"]');
    expect(attacker.text()).toContain('Амат');
    expect(attacker.text()).toContain('Элизиф');
    expect(attacker.text()).toContain('9/12');

    const defender = wrapper.find('[data-side="defender"]');
    // у места компьютера строки игрока нет вовсе (решение владельца): видно бойца и его здоровье
    expect(defender.text()).toContain('Тото');
    expect(defender.text()).not.toContain('Компьютер');
    expect(defender.text()).toContain('4/4');
  });

  it('пас защитника помечает слот пустым, а не «ждём карту»', async () => {
    openBattle();
    session.combat.value = { ...combatFixture(), stage: 'reveal', attackValue: 4, defenseValue: 0 };
    const wrapper = mountWindow();
    await nextTick();

    expect(wrapper.find('[data-side="defender"]').text()).toContain('Без защиты');
  });

  it('чужую карту до вскрытия проекция прячет — в слоте лежит рубашка колоды', async () => {
    openBattle();
    // проекция не отдаёт карту вовсе: ключа нет, а не «карта равна null»
    delete session.combat.value.attackCard;
    delete session.combat.value.attackValue;
    const wrapper = mountWindow();
    await nextTick();

    const slot = wrapper.find('[data-side="attacker"] [data-battle-back]');
    expect(slot.exists()).toBe(true);
    expect(slot.find('img').attributes('src')).toContain('card-back');
    expect(wrapper.find('[data-side="attacker"]').text()).not.toContain('Карта закрыта');
    expect(wrapper.text()).not.toContain('урон');
  });

  it('нет рубашки в паке — слот залит цветом героя, без надписи', async () => {
    openBattle();
    delete session.combat.value.attackCard;
    delete session.combat.value.attackValue;
    session.players.value[0].heroId = 'ifrit';
    const wrapper = mountWindow();
    await nextTick();

    const slot = wrapper.find('[data-side="attacker"] [data-battle-back]');
    expect(slot.exists()).toBe(true);
    expect(slot.find('img').exists()).toBe(false);
    expect(slot.attributes('style')).toContain('#22d3ee');
    expect(wrapper.text()).not.toContain('Карта закрыта');
  });

  it('мечи видны с самого начала боя, в том числе пока защитник думает', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    expect(wrapper.find('[data-battle-swords]').exists()).toBe(true);

    session.combat.value = { ...combatFixture(), stage: 'reveal' };
    await nextTick();
    expect(wrapper.find('[data-battle-swords]').exists()).toBe(true);
  });

  it('изменённое число карты показывается другим цветом и подписью', async () => {
    openBattle();
    session.combat.value = { ...combatFixture(), stage: 'reveal', attackValue: 5, defenseValue: 2 };
    const wrapper = mountWindow();
    await nextTick();

    const attacker = wrapper.find('[data-side="attacker"]');
    const card = attacker.find('[data-card]');
    expect(card.attributes('data-value')).toBe('5');
    expect(card.attributes('data-value-changed')).toBe('true');
    expect(attacker.find('[data-battle-value]').text()).toContain('+1');
    expect(wrapper.find('[data-battle-window]').text()).toContain('свойства карт');
  });

  it('карта усиления ложится поверх той карты, чей шаг её потратил', async () => {
    openBattle();
    session.players.value[0].discard = [
      {
        id: 'quiet',
        instanceId: 'quiet_1',
        title: 'Тихий шаг',
        type: 'defense',
        value: 2,
        text: '',
      },
    ];
    session.combat.value = {
      ...combatFixture(),
      stage: 'reveal',
      effects: [
        {
          order: 1,
          moment: 'immediately',
          side: 'attacker',
          cardId: 'a1',
          playerId: 'p1',
          status: 'applied',
          cards: ['quiet_1'],
        },
      ],
    };
    const wrapper = mountWindow();
    await nextTick();

    const attacker = wrapper.find('[data-side="attacker"]');
    expect(attacker.find('[data-battle-boost]').exists()).toBe(true);
    expect(attacker.find('[data-battle-boost]').text()).toContain('Тихий шаг');
    expect(wrapper.find('[data-side="defender"]').find('[data-battle-boost]').exists()).toBe(false);
  });
});

describe('окно битвы: лента шагов с паузами', () => {
  it('после боя окно остаётся, шаги идут по одному, урон — последним', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    // окно живо: шаги, которые игрок уже видел вживую, не проигрываются заново — лента продолжает с паузы
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
    expect(wrapper.findAll('[data-battle-step-status]')).toHaveLength(1);
    // карты закрытого боя окно нашло в сбросах — обе стороны видны
    expect(wrapper.text()).toContain('Слепая ярость');
    expect(wrapper.text()).toContain('Клёпка');

    // лента доигрывает оставшийся шаг и переходит к урону
    await passTime(ANIMATION_DURATIONS.battleStep);
    expect(wrapper.findAll('[data-battle-step-status]')).toHaveLength(2);
    expect(wrapper.findAll('[data-battle-step-status]')[1].text()).toBe('сработало');

    await passTime(ANIMATION_DURATIONS.battleDamage);
    // последним — урон: у бойца появилась строка со снятым здоровьем
    expect(wrapper.find('[data-battle-taken]').text()).toBe('урон 3');

    await passTime(ANIMATION_DURATIONS.battleDamage);
    // лента доиграла, но окно остаётся с итогом: все шаги, урон у бойца и кнопка «Закрыть»
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
    expect(wrapper.findAll('[data-battle-step-status]')).toHaveLength(2);
    expect(wrapper.find('[data-battle-taken]').text()).toBe('урон 3');
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);

    await wrapper.find('[data-battle-close]').trigger('click');
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);
  });

  it('бонус следующей атаки из хода — строкой ленты: видно, откуда +2', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle({ turnAttackBonus: 2 });
    await wrapper.find('[data-battle-skip]').trigger('click');

    const rows = wrapper.findAll('[data-battle-step-property]').map(row => row.text());
    expect(rows).toContain('Амат: следующая атака — значение карты +2');
  });

  it('клик по строке свойства не меняет её цвет', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    await passTime(ANIMATION_DURATIONS.battleReveal);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleDamage);

    const rows = wrapper.findAll('[data-battle-step]');
    expect(rows).toHaveLength(2);
    expect(rows[0].classes()).not.toContain('bg-brick/15');

    await rows[0].trigger('mouseenter');
    expect(rows[0].classes()).not.toContain('bg-brick/15');

    await rows[0].trigger('click');
    expect(rows[0].classes()).not.toContain('bg-brick/15');
    expect(rows[1].classes()).not.toContain('bg-brick/15');

    // повторный клик тоже ничего не меняет
    await rows[0].trigger('click');
    expect(rows[0].classes()).not.toContain('bg-brick/15');
  });

  it('показывает итог битвы: числа, урон и по кому он пришёлся', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    await passTime(ANIMATION_DURATIONS.battleReveal);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleDamage);

    expect(wrapper.find('[data-battle-done]').exists()).toBe(true);

    // урон карт получает проигравшая сторона — защитник-помощник
    const hits = wrapper.findAll('[data-battle-result]');
    expect(hits).toHaveLength(1);
    expect(hits[0].text()).toContain('Тото');
    expect(hits[0].text()).toContain('урон 3');
    // итоговой строки «битва 5 − 2 = 3» и счётчика карт в окне больше нет
    expect(wrapper.find('[data-battle-totals]').exists()).toBe(false);
  });

  it('свойство, раскрывшее карту, пишет её результатом: тип, значение, бонус и подсказка', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    session.combat.value = null;
    session.lastCombat.value = {
      ...finishedRecord(),
      effects: [
        {
          order: 1,
          moment: 'afterCombat',
          side: 'defender',
          cardId: 'd1',
          status: 'applied',
          reveal: [
            {
              playerId: 'p2',
              cards: [
                {
                  cardId: 'sand_1',
                  name: 'Зыбучая западня',
                  type: 'attack',
                  value: 5,
                  bonus: 3,
                  text: 'ПОСЛЕ БИТВЫ: нанесите 2 урона.',
                },
              ],
            },
          ],
        },
      ],
    };
    await nextTick();

    await passTime(ANIMATION_DURATIONS.battleReveal);
    await passTime(ANIMATION_DURATIONS.battleStep);

    // раскрытие — результат свойства, а не отдельная плашка сбоку
    const result = wrapper.find('[data-battle-step-result]');
    expect(result.exists()).toBe(true);
    expect(result.text()).toContain('Раскрыта карта «Зыбучая западня»');
    expect(result.text()).toContain('· атака · значение 5 · бонус 3');

    // по названию карты — подсказка с её текстом
    const cardName = wrapper.find('[data-battle-step-card]');
    expect(cardName.text()).toBe('Зыбучая западня');
    const { default: ATooltip } = await import('~/components/atoms/ATooltip.vue');
    const tips = wrapper.findAllComponents(ATooltip).map(entry => entry.props('text'));
    expect(tips).toContain('ПОСЛЕ БИТВЫ: нанесите 2 урона.');
  });

  it('выбранная карта в результате: название, подсказка, тип, значение и бонус', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    session.combat.value = null;
    session.lastCombat.value = {
      ...finishedRecord(),
      effects: [
        {
          order: 1,
          moment: 'afterCombat',
          side: 'attacker',
          cardId: 'a1',
          status: 'applied',
          // ключи карты — отдельно, её вид — снимком: строку печатает снимок
          cards: ['mirror_1'],
          pickedCards: [
            {
              playerId: 'p2',
              key: 'mirror_1',
              title: 'Вдвоём не страшно',
              type: 'defense',
              value: 3,
              bonus: 2,
              text: 'ВО ВРЕМЯ БИТВЫ: значение карты +2.',
            },
          ],
        },
      ],
    };
    await nextTick();

    await passTime(ANIMATION_DURATIONS.battleStep);

    const result = wrapper.find('[data-battle-step-result]');
    expect(result.exists()).toBe(true);
    expect(result.text()).toContain('выбрана карта «Вдвоём не страшно»');
    expect(result.text()).toContain('· защита · значение 3 · бонус 2');
    // пустых кавычек больше нет: имя карты и её числа на месте
    expect(result.text()).not.toContain('«»');

    const cardName = wrapper.find('[data-battle-step-card]');
    expect(cardName.text()).toBe('Вдвоём не страшно');
    const { default: ATooltip } = await import('~/components/atoms/ATooltip.vue');
    const tips = wrapper.findAllComponents(ATooltip).map(entry => entry.props('text'));
    expect(tips).toContain('ВО ВРЕМЯ БИТВЫ: значение карты +2.');
  });

  it('вылеченный в битве боец урона не получает: строки «урон» у него нет', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    session.combat.value = null;
    session.lastCombat.value = {
      ...finishedRecord(),
      effects: [
        {
          order: 1,
          moment: 'afterCombat',
          side: 'defender',
          cardId: 'd1',
          status: 'applied',
          hurt: [],
          heal: [{ fighterId: 'f2', amount: 3 }],
        },
      ],
    };
    await nextTick();

    await passTime(ANIMATION_DURATIONS.battleReveal);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleDamage);

    // урон 3 от разницы чисел погасило лечение на 3: показывать нечего
    expect(wrapper.find('[data-battle-taken]').exists()).toBe(false);
    expect(wrapper.findAll('[data-battle-result]')).toHaveLength(0);
  });

  it('пока итог на экране, об этом знает композиция: компьютер ждёт кнопку', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    // лента ещё играет, но битва уже кончилась: окно держит итог, а компьютер не должен ходить
    expect(battleResultShown().value).toBe(true);

    await passTime(ANIMATION_DURATIONS.battleReveal);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleDamage);
    expect(wrapper.find('[data-battle-done]').exists()).toBe(true);
    expect(battleResultShown().value).toBe(true);

    await wrapper.find('[data-battle-close]').trigger('click');
    expect(battleResultShown().value).toBe(false);
  });

  /**
   * Погибли оба героя битвы, а партия идёт: закрывать итог некому — оба участника уже смотрят окно
   * поражения. Окно снимается само, но своим числом (`TIMEOUTS.battleResultBothDead`, 20 с), иначе
   * ход стоял бы, пока кто-нибудь не нажмёт «Закрыть», которого у выбывшего нет (`isGameOver`).
   */
  it('оба героя битвы погибли, а партия идёт: окно снимается само через 20 с', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    // бой закрылся: оба участника выбыли, третий за столом жив
    session.players.value = bothFallenFixture();
    // лента доиграна сразу — таймер окна стартует отсюда, и числа проверяются точно
    await wrapper.find('[data-battle-skip]').trigger('click');
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);

    await passTime(TIMEOUTS.battleResultBothDead - 1000);
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);

    await passTime(2000);
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);
    expect(battleResultShown().value).toBe(false);
  });

  /**
   * Бой с живым участником сам не закрывается (просьба владельца): «времени на чтение» у окна участника
   * нет — закрывает только он. Страховка на случай, что он ушёл от стола, — `battleResultFallback`.
   */
  it('боец жив — окно ждёт «Закрыть», а через 3 минуты закрывается страховкой', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    session.players.value = bothFallenFixture({ attackerAlive: true });
    // движок держит ход за итогом: пока окно открыто, бой ждёт «Закрыть» (`awaitingBattleClose`)
    session.awaitingBattleClose.value = {
      playerId: 'p1',
      attackerPlayerId: 'p1',
      defenderPlayerId: 'p2',
    };
    await wrapper.find('[data-battle-skip]').trigger('click');
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);

    // «время на чтение» боя ботов здесь не работает: две минуты стоим — окно на экране
    await passTime(TIMEOUTS.botBattleRead + TIMEOUTS.battleResultBothDead + 5000);
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);

    // страховка: дальше не ждём вечно — окно снимается и закрывает бой
    await passTime(TIMEOUTS.battleResultFallback);
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);
    expect(session.onCloseBattle).toHaveBeenCalled();
  });

  /**
   * В партии «один живой игрок против ботов» ждать некому: страховки по времени нет вовсе (просьба
   * владельца) — окно снимает только сам человек кнопкой «Закрыть».
   */
  it('единственный человек в партии с ботами — таймера нет, окно ждёт «Закрыть»', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    session.players.value = bothFallenFixture({ attackerAlive: true }).map(entry => ({
      ...entry,
      control: entry.id === 'p1' ? 'human' : 'ai',
    }));
    session.awaitingBattleClose.value = {
      playerId: 'p1',
      attackerPlayerId: 'p1',
      defenderPlayerId: 'p2',
    };
    await wrapper.find('[data-battle-skip]').trigger('click');
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);

    await passTime(TIMEOUTS.battleResultFallback + TIMEOUTS.botBattleRead + 5000);
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);
    expect(session.onCloseBattle).not.toHaveBeenCalled();
  });

  /**
   * Один аккаунт на несколько героев — это места с **одним именем**, а не два игрока. В таком столе бой
   * двух компьютеров закрывает человек любым своим местом: раньше «единственным человеком» считалось
   * только одно место, и у аккаунта с двумя героями кнопки «Закрыть» не было вовсе — окно снимал таймер
   * бота (замечание владельца: «где кнопка закрыть?»).
   */
  it('аккаунт с двумя героями закрывает бой двух компьютеров: кнопка есть, таймеров нет', async () => {
    session.you.value = 'p4';
    session.players.value = accountFixture();
    session.combat.value = botsBattleFixture();
    const wrapper = mountWindow();
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
    // пока лента играет, итога ещё нет: «Закрыть» появляется вместе с ним
    expect(wrapper.find('[data-battle-close]').exists()).toBe(false);

    session.combat.value = null;
    session.lastCombat.value = botsBattleRecord();
    await nextTick();

    expect(wrapper.find('[data-battle-done]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);

    // окна прошлых тестов остаются смонтированными и отзываются на общую сессию: считаем только это
    session.onCloseBattle.mockClear();

    // ни страховки на ушедшего от стола, ни «времени на чтение» бота: окно держит человек
    await passTime(TIMEOUTS.battleResultFallback + TIMEOUTS.botBattleRead + 5000);
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
    expect(session.onCloseBattle).not.toHaveBeenCalled();

    await wrapper.find('[data-battle-close]').trigger('click');
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);
    expect(session.onCloseBattle).toHaveBeenCalled();
  });

  it('вскрытие берёт карты из записи боя: в снимке их нет, сброс ещё пуст', async () => {
    session.you.value = 'p2';
    // защитнику проекция карту атакующего до вскрытия не отдаёт — снимок боя снят без неё
    session.players.value = playersFixture();
    session.combat.value = { ...combatFixture(), attackCard: undefined };
    const wrapper = mountWindow();
    await nextTick();

    session.combat.value = null;
    session.lastCombat.value = {
      ...finishedRecord(),
      attackCard: {
        id: 'a1',
        instanceId: 'a1',
        title: 'Слепая ярость',
        type: 'attack',
        value: 4,
        text: '',
      },
      defenseCard: {
        id: 'd1',
        instanceId: 'd1',
        title: 'Клёпка',
        type: 'defense',
        value: 2,
        text: '',
      },
    };
    await nextTick();

    expect(wrapper.find('[data-side="defender"] [data-card]').attributes('data-card')).toBe(
      'Клёпка',
    );
    expect(wrapper.find('[data-side="attacker"] [data-card]').attributes('data-card')).toBe(
      'Слепая ярость',
    );
    expect(wrapper.text()).not.toContain('Без защиты');
    expect(wrapper.text()).not.toContain('Карта закрыта');
  });

  it('скорость анимации из настроек задаёт паузы ленты', async () => {
    const { setAnimation, duration } = useSettings();
    setAnimation('fast');

    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    await finishBattle();

    // «быстро» — та же лента, но короче: паузы берём у настройки, а не у базовых чисел.
    // Первый шаг уже виден (его игрок смотрел вживую), лента идёт со второго
    await passTime(duration('battleStep'));
    expect(wrapper.findAll('[data-battle-step-status]')).toHaveLength(2);
    expect(duration('battleStep')).toBeLessThan(ANIMATION_DURATIONS.battleStep);

    // и до конца она доходит за поделённое время, а не за базовое
    await passTime(duration('battleDamage'));
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);
  });

  it('«Пропустить» доигрывает ленту сразу и оставляет итог', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    await wrapper.find('[data-battle-skip]').trigger('click');

    expect(wrapper.findAll('[data-battle-step-status]')).toHaveLength(2);
    expect(wrapper.find('[data-battle-taken]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);
  });

  it('пробел пропускает ленту, как клик по окну', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await nextTick();
    expect(wrapper.findAll('[data-battle-step-status]')).toHaveLength(2);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);
  });

  it('битва без свойств и без урона показывает итог сразу: ленте ждать нечего', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    session.combat.value = null;
    session.lastCombat.value = {
      attackerPlayerId: 'p1',
      defenderPlayerId: 'p2',
      attackerFighterId: 'f1',
      targetFighterId: 'f2',
      attackValue: 2,
      defenseValue: 2,
      combatDamage: 0,
      effects: [],
    };
    await nextTick();

    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
    // числа боя отдельной строкой больше не пишем: у сторон только их карты и здоровье
    expect(wrapper.text()).not.toContain('2 − 2');
    expect(wrapper.findAll('[data-battle-side]')).toHaveLength(2);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);

    await wrapper.find('[data-battle-close]').trigger('click');
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);
  });

  it('итог убирает действие вне окна: клик по кнопке действия, а клик мимо — нет', async () => {
    openBattle();
    const { default: FinishButton } =
      await import('../../../app/components/molecules/game/controls/FinishButton.vue');
    const wrapper = mount(
      defineComponent({ setup: () => () => h('div', [h(BattleWindow), h(FinishButton)]) }),
      { global: { stubs: { NuxtIcon: IconStub } }, attachTo: document.body },
    );
    await nextTick();

    await finishBattle();
    await passTime(ANIMATION_DURATIONS.battleReveal);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleDamage);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);

    session.okControl.value = { visible: true, enabled: true, label: 'Закончить действие' };
    await nextTick();

    await wrapper.find('header').trigger('pointerdown');
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);

    wrapper.find('[data-ok-control]').element.dispatchEvent(pointerEvent('pointerdown'));
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);
  });

  it('итог боя ботов: «Закрыть» не пропадает, когда список игроков приходит пустым', async () => {
    openBattle();
    // партия «один человек против ботов»: закрывать итог боя двух компьютеров больше некому
    session.players.value = session.players.value.map(entry => ({
      ...entry,
      control: entry.id === 'p1' ? 'human' : 'ai',
    }));
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    await passTime(ANIMATION_DURATIONS.battleReveal);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleDamage);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);

    // проекция пришла заново собранной и без игроков: признак «я здесь единственный живой» уже
    // запомнен на момент показа итога, и кнопка остаётся (замечание владельца)
    session.players.value = [];
    await nextTick();
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);
  });

  it('итог битвы показывает и зрителю, но закрыть его может только её участник', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    await passTime(ANIMATION_DURATIONS.battleReveal);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleDamage);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);

    // ход перешёл третьему игроку: итог чужой битвы он тоже видит (карты и свойства открыты всем),
    // но кнопки «Закрыть» у него нет — окно снимает таймер
    session.you.value = 'p3';
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(false);

    session.you.value = 'p1';
    await nextTick();
    expect(wrapper.find('[data-battle-close]').exists()).toBe(true);
  });

  it('закрытая битва сама не возвращается, а следующая битва открывает окно заново', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await finishBattle();
    await wrapper.find('[data-battle-skip]').trigger('click');
    await wrapper.find('[data-battle-close]').trigger('click');
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);

    session.players.value = playersFixture();
    session.steps.value = 1;
    await nextTick();
    expect(wrapper.find('[data-battle-window]').exists()).toBe(false);

    openBattle();
    await nextTick();
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-close]').exists()).toBe(false);
  });
});

describe('окно битвы: пауза решения не меняет его вид', () => {
  it('пауза выбора оставляет развёрнутое окно развёрнутым', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);

    session.targeting.value = { kind: 'fighters', source: 'a1', playerId: 'p1', required: true };
    session.askingCard.value = session.combat.value.attackCard;
    await nextTick();

    // окно остаётся полным: игрок видит ленту и карту, карта-вопрос не подменяет его
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-asking]').exists()).toBe(false);

    session.targeting.value = null;
    session.askingCard.value = null;
    await nextTick();

    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
  });

  it('чужое окно выбора окно битвы не сворачивает: оно сворачивается только на своём', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    // проекция отдаёт чужое окно всем (кто выбирает и чем) — сворачиваться на нём нельзя
    session.targeting.value = { kind: 'fighters', source: 'a1', playerId: 'p2', required: true };
    await nextTick();
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
  });

  it('свёрнутое вручную окно и на паузе остаётся только миниатюрой, без карты-вопроса', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await wrapper.find(`[aria-label="${TOOLTIPS.battle.minimize()}"]`).trigger('click');
    expect(wrapper.find('[data-battle-body]').exists()).toBe(false);

    session.targeting.value = { kind: 'fighters', source: 'a1', playerId: 'p1', required: true };
    session.askingCard.value = session.combat.value.attackCard;
    await nextTick();
    // пауза не разворачивает окно само: каким игрок его оставил, таким оно и остаётся
    expect(wrapper.find('[data-battle-body]').exists()).toBe(false);
    // при свёрнутом окне выбора эффекта верхней панели с картой и кнопкой нет
    expect(wrapper.find('[data-battle-asking]').exists()).toBe(false);

    await wrapper.find('[data-battle-mini]').trigger('click');
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
  });

  it('свёрнутое вручную окно показывает миниатюру со стадией и числами и разворачивается кликом', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    await wrapper.find(`[aria-label="${TOOLTIPS.battle.minimize()}"]`).trigger('click');
    expect(wrapper.find('[data-battle-mini]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-body]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Битва');
    expect(wrapper.text()).toContain('защита');

    await wrapper.find('[data-battle-mini]').trigger('click');
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
  });

  it('захват указателя не уводит клик с кнопок: свёрнуть и развернуть можно обычным кликом', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();

    // захват указателя на шапке увёл бы клик с кнопки на саму шапку — кнопки перестали бы работать
    const capture = vi.fn();
    wrapper.find('header').element.setPointerCapture = capture;
    const minimize = wrapper.find(`[aria-label="${TOOLTIPS.battle.minimize()}"]`);
    minimize.element.dispatchEvent(pointerEvent('pointerdown'));
    expect(capture).not.toHaveBeenCalled();

    await minimize.trigger('click');
    expect(wrapper.find('[data-battle-mini]').exists()).toBe(true);

    // миниатюра — ручка свёрнутого окна, поэтому указатель берёт она сама: клик остаётся её кликом
    const mini = wrapper.find('[data-battle-mini]');
    mini.element.setPointerCapture = capture;
    mini.element.dispatchEvent(pointerEvent('pointerdown'));
    document.dispatchEvent(pointerEvent('pointerup'));
    expect(capture).toHaveBeenCalled();

    await mini.trigger('click');
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
  });

  it('новая битва открывается развёрнутой: свёрнутую миниатюру игрок пропустит', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    await wrapper.find(`[aria-label="${TOOLTIPS.battle.minimize()}"]`).trigger('click');

    session.combat.value = null;
    await nextTick();
    openBattle();
    await nextTick();

    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
  });
});

describe('окно битвы: режим поля', () => {
  const mountFocused = () =>
    mount(BattleWindow, {
      props: { focus: true },
      global: { stubs: { NuxtIcon: IconStub } },
    });

  it('включение режима поля сворачивает открытое окно', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);

    await wrapper.setProps({ focus: true });

    expect(wrapper.find('[data-battle-mini]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-body]').exists()).toBe(false);
  });

  it('битва, начавшаяся в режиме поля, приходит миниатюрой и разворачивается кликом', async () => {
    const wrapper = mountFocused();
    openBattle();
    await nextTick();

    expect(wrapper.find('[data-battle-mini]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-body]').exists()).toBe(false);

    await wrapper.find('[data-battle-mini]').trigger('click');
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
  });

  it('итог битвы окно само не разворачивает: режим поля держит его свёрнутым', async () => {
    openBattle();
    const wrapper = mountFocused();
    await nextTick();
    await finishBattle();
    await passTime(ANIMATION_DURATIONS.battleReveal);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleStep);
    await passTime(ANIMATION_DURATIONS.battleDamage);

    expect(wrapper.find('[data-battle-mini]').exists()).toBe(true);
    expect(wrapper.find('[data-battle-body]').exists()).toBe(false);
  });
});

describe('окно битвы: размер и место', () => {
  it('перетаскивание шапки переносит окно в координаты экрана', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    stubFrame(wrapper);

    await drag(
      wrapper.find('header').element,
      { clientX: 100, clientY: 80 },
      { clientX: 300, clientY: 200 },
    );

    expect(wrapper.find('section').classes()).toContain('fixed');
    expect(styleOf(wrapper)).toMatchObject({ left: 320, top: 210 });
  });

  it('кнопки шапки не тянут окно: сворачивание не переставляет его', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    stubFrame(wrapper);

    const button = wrapper.find(`[aria-label="${TOOLTIPS.battle.minimize()}"]`);
    button.element.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 80 }));

    expect(wrapper.find('section').classes()).not.toContain('fixed');
    expect(wrapper.find('section').attributes('style')).toBeUndefined();
  });

  it('свёрнутое окно тянется за миниатюру: перенос её не разворачивает, а клик — разворачивает', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    stubFrame(wrapper);
    await wrapper.find(`[aria-label="${TOOLTIPS.battle.minimize()}"]`).trigger('click');

    await drag(
      wrapper.find('[data-battle-mini]').element,
      { clientX: 100, clientY: 80 },
      { clientX: 300, clientY: 200 },
    );

    expect(wrapper.find('section').classes()).toContain('fixed');
    expect(styleOf(wrapper)).toMatchObject({ left: 320, top: 210 });
    expect(wrapper.find('[data-battle-body]').exists()).toBe(false);

    // клик, который браузер присылает после переноса, гасит признак переноса и окно не разворачивает
    await wrapper.find('[data-battle-mini]').trigger('click');
    expect(wrapper.find('[data-battle-body]').exists()).toBe(false);

    await wrapper.find('[data-battle-mini]').trigger('click');
    expect(wrapper.find('[data-battle-body]').exists()).toBe(true);
  });

  it('растягивание за угол меняет размер окна', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    stubFrame(wrapper);

    await resize(wrapper, { clientX: 600, clientY: 400 }, { clientX: 700, clientY: 470 });

    expect(styleOf(wrapper)).toMatchObject({ left: 120, top: 90, width: 740, height: 570 });
  });

  it('ниже вменяемого минимума окно не сжимается', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    stubFrame(wrapper);

    await resize(wrapper, { clientX: 600, clientY: 400 }, { clientX: 0, clientY: 0 });

    expect(styleOf(wrapper)).toMatchObject({
      width: BATTLE_MIN_SIZE.width,
      height: BATTLE_MIN_SIZE.height,
    });
  });

  it('за край экрана окно не уезжает: предел — экран без запаса', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    stubFrame(wrapper);

    await resize(wrapper, { clientX: 600, clientY: 400 }, { clientX: 99999, clientY: 99999 });

    const { width, height } = styleOf(wrapper);
    expect(width).toBe(Math.max(BATTLE_MIN_SIZE.width, window.innerWidth - SCREEN_MARGIN * 2));
    expect(height).toBe(Math.max(BATTLE_MIN_SIZE.height, window.innerHeight - SCREEN_MARGIN * 2));
  });

  it('размер меняется и с клавиатуры: ручку берут Tab, растят стрелками', async () => {
    openBattle();
    const wrapper = mountWindow();
    await nextTick();
    stubFrame(wrapper);

    const handle = wrapper.find('[data-battle-resize]');
    expect(handle.attributes('tabindex')).toBe('0');
    await handle.trigger('keydown', { key: 'ArrowRight' });
    await handle.trigger('keydown', { key: 'ArrowDown' });

    expect(styleOf(wrapper)).toMatchObject({ width: 664, height: 524 });
  });
});
