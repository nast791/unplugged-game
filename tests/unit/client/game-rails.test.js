// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
 * Экран партии держится на трёх правилах чтения партии, которые стерегутся здесь:
 * 1) **свой ход виден на гексе героя**, чужой — нет: акцентная рамка стоит только у того, чей ход, иначе
 *    за столом на четверых непонятно, кто сейчас играет;
 * 2) **у гекса панель карт над верхней гранью**: рука с лимитом, колода и сброс, клик по зоне
 *    открывает её окно;
 * 3) **гекс несёт аватар героя** — портрет берётся из вида партии, а не из пака героя.
 *
 * `GameHeroList.vue`/`TopActions.vue`/`HandFan.vue` — SFC приложения: `ref`/`computed`/`watch`/`onMounted`
 * приходят автоимпортами Nuxt, в тесте кладём их в `globalThis` до импорта компонентов (как
 * `board-clicks.test.js`).
 */
globalThis.ref = ref;
globalThis.computed = computed;
globalThis.watch = watch;
globalThis.nextTick = nextTick;
globalThis.onMounted = onMounted;
globalThis.onBeforeUnmount = onBeforeUnmount;

const hero = (id, name, hp, startHp = hp) => ({
  id,
  group: id,
  type: 'hero',
  name,
  currentHp: hp,
  startHp,
  image: `${id}.png`,
});

const sidekick = (id, name, hp, startHp) => ({
  id,
  group: id,
  type: 'sidekick',
  name,
  currentHp: hp,
  startHp,
  image: `${id}.png`,
});

const players = [
  {
    id: 'anubis',
    order: 1,
    control: 'human',
    name: 'Я',
    color: '#e5c07b',
    fighters: [hero('anubis-hero', 'Анубис', 14, 15)],
    lost: [],
    items: [],
    hand: [{ id: 'a', instanceId: 'h1', title: 'Суд молчит', type: 'attack', value: 4, bonus: 2 }],
    handCount: 1,
    deckCount: 12,
    discardCount: 1,
  },
  {
    id: 'dorothy',
    order: 2,
    control: 'ai',
    name: '',
    color: '#8b5cf6',
    fighters: [hero('dorothy-hero', 'Дороти', 16), sidekick('gorgon', 'Горгона', 0, 4)],
    lost: [sidekick('harpy', 'Гарпия', 0, 5)],
    items: [{ id: 'bow', name: 'Лук', state: 'active' }],
    hand: [
      { id: 'b', instanceId: 'h2', title: 'Взгляд', type: 'scheme', value: 2, bonus: 1 },
      { id: 'c', instanceId: 'h3', title: 'Щит', type: 'defense', value: 3, bonus: 1 },
    ],
    handCount: 2,
    deckCount: 10,
    discardCount: 0,
  },
];

const openModal = vi.fn();
const openGameMenu = vi.fn();
const onDeckClick = vi.fn();
const onFinishAction = vi.fn();
const playCard = vi.fn();

vi.mock('~/composables/game/useGameSession.js', async () => {
  const { computed, ref } = await import('vue');
  const session = {
    players: ref(players),
    you: ref('anubis'),
    currentPlayerId: ref('anubis'),
    actionsLeft: ref(2),
    actionsTotal: ref(2),
    actionsBonus: ref(0),
    isPlacement: ref(false),
    choices: ref([]),
    targetingChoices: ref([]),
    movement: ref(null),
    movementBonus: ref(0),
    battleRoles: ref({ attackerPlayerId: null, defenderPlayerId: null }),
    deckClickable: computed(() => true),
    okControl: ref({ visible: false, enabled: false, label: null }),
    choicePicked: ref([]),
    choiceComplete: ref(false),
    pending: ref(false),
    isGameOver: ref(false),
    onDeckClick,
    onFinishAction,
    myHand: ref([...players[0].hand]),
    isCardPlayable: () => true,
    onCardClick: playCard,
  };
  return { useGameSession: () => session, session };
});

vi.mock('~/composables/api/heroes.js', () => ({
  useHeroPacks: () => ({ load: vi.fn(), heroPack: () => ({}) }),
}));

vi.mock('~/composables/ui/useModal.js', () => ({
  openModal,
  closeModal: vi.fn(),
  isAnyModalOpen: () => ref(false),
  useIsModalOpen: () => ref(false),
  getActiveModals: () => ref([]),
  useModalPayload: () => ref(null),
}));

vi.mock('~/composables/game/useGameMenu.js', async () => {
  const { ref } = await import('vue');
  return {
    openGameMenu,
    closeGameMenu: vi.fn(),
    useGameMenu: () => ({ open: ref(false) }),
  };
});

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

// Гекс героя: здесь проверяется только его состояние, гексагон и аватар рисует он сам.
vi.mock('~/components/game/GameHeroHex.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'GameHeroHex',
      props: {
        name: { type: String, default: '' },
        color: { type: String, default: '' },
        hp: { type: [Number, String], default: null },
        hpPercent: { type: Number, default: null },
        item: { type: String, default: '' },
        actionLeft: { type: Number, default: null },
        actionTotal: { type: Number, default: null },
        active: { type: Boolean, default: false },
        dead: { type: Boolean, default: false },
        silent: { type: Boolean, default: false },
        portrait: { type: String, default: '' },
        battleRole: { type: String, default: '' },
        control: { type: String, default: '' },
      },
      emits: ['click', 'ownerClick'],
      setup(props, { emit }) {
        return () =>
          h('div', [
            h('button', {
              'type': 'button',
              'data-hex': props.name,
              'data-active': String(props.active),
              'data-dead': String(props.dead),
              'data-silent': String(props.silent),
              'data-color': props.color,
              'data-hp': String(props.hp ?? ''),
              'data-hp-percent': props.hpPercent == null ? '' : String(props.hpPercent),
              'data-item': props.item,
              'data-action-left': props.actionLeft == null ? '' : String(props.actionLeft),
              'data-action-total': props.actionTotal == null ? '' : String(props.actionTotal),
              'data-portrait': props.portrait,
              'data-battle-role': props.battleRole,
              onClick: event => emit('click', event),
            }),
            props.control
              ? h('button', {
                  type: 'button',
                  'data-hex-owner-token': props.control,
                  onClick: event => emit('ownerClick', event),
                })
              : null,
          ]);
      },
    }),
  };
});

vi.mock('~/components/game/PilesPanel.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'PilesPanel',
      props: { player: { type: Object, default: () => ({}) } },
      emits: ['open'],
      setup(props, { emit }) {
        return () =>
          h('div', { 'data-piles': props.player?.id }, [
            ...['hand', 'deck', 'discard'].map(key =>
              h('button', {
                'type': 'button',
                'data-piles-open': key,
                'onClick': () => emit('open', key),
              }),
            ),
          ]);
      },
    }),
  };
});

vi.mock('~/components/cards/Card.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'Card',
      props: {
        card: { type: Object, required: true },
        disabled: { type: Boolean, default: false },
        boost: { type: Boolean, default: false },
      },
      setup(props) {
        return () => h('div', { 'data-testid': 'card', 'data-card': props.card.instanceId });
      },
    }),
  };
});

const { default: GameHeroList } =
  await import('../../../app/components/game/GameHeroList.vue');
const { default: TopActions } = await import('../../../app/components/game/TopActions.vue');
const { default: HandFan } = await import('../../../app/components/game/HandFan.vue');
const { session } = await import('~/composables/game/useGameSession.js');
const { useConfirm, answerConfirm } = await import('~/composables/ui/useConfirm.js');
const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup(props) {
    return () => h('span', { 'data-icon-name': props.name });
  },
});

const wrappers = [];

const mountRail = () => {
  const wrapper = mount(GameHeroList, { global: { components: { Icon: IconStub } } });
  wrappers.push(wrapper);
  return wrapper;
};

const rowsOf = wrapper => wrapper.findAll('[data-hex]');

afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount());
  vi.clearAllMocks();
  session.players.value = players;
  session.you.value = 'anubis';
  session.choices.value = [];
  session.targetingChoices.value = [];
  session.isPlacement.value = false;
  session.currentPlayerId.value = 'anubis';
  session.movement.value = null;
  session.battleRoles.value = { attackerPlayerId: null, defenderPlayerId: null };
});

describe('рельс героев', () => {
  it('рисует по гексу на каждого героя, активный — крайним справа', () => {
    const wrapper = mountRail();
    const names = rowsOf(wrapper).map(node => node.attributes('data-hex'));

    expect(names).toEqual(['Дороти', 'Анубис']);
  });

  it('сдвигает ряд на одно место, когда ход переходит дальше', async () => {
    const wrapper = mountRail();

    session.currentPlayerId.value = 'dorothy';
    await nextTick();

    expect(rowsOf(wrapper).map(node => node.attributes('data-hex'))).toEqual(['Анубис', 'Дороти']);
  });

  it('подсвечивает гекс героя, чей ход, и гасит остальные', () => {
    const wrapper = mountRail();
    const [dorothy, anubis] = rowsOf(wrapper);

    expect(anubis.attributes('data-active')).toBe('true');
    expect(dorothy.attributes('data-active')).toBe('false');
  });

  it('в битве отдаёт гексам роли атакующего и защитника', async () => {
    const wrapper = mountRail();

    session.battleRoles.value = { attackerPlayerId: 'anubis', defenderPlayerId: 'dorothy' };
    await nextTick();

    expect(
      Object.fromEntries(
        rowsOf(wrapper).map(node => [
          node.attributes('data-hex'),
          node.attributes('data-battle-role'),
        ]),
      ),
    ).toEqual({ Дороти: 'defender', Анубис: 'attacker' });
  });

  it('отдаёт гексу аватар героя из вида партии', () => {
    const wrapper = mountRail();

    expect(rowsOf(wrapper).map(node => node.attributes('data-portrait'))).toEqual([
      'dorothy-hero.png',
      'anubis-hero.png',
    ]);
  });

  it('отдаёт гексу текущее здоровье героя', () => {
    const wrapper = mountRail();

    expect(rowsOf(wrapper).map(node => node.attributes('data-hp'))).toEqual(['16', '14']);
  });

  it('передаёт гексу долю здоровья от стартового', () => {
    const wrapper = mountRail();
    const [dorothy, anubis] = rowsOf(wrapper);

    expect(Number(anubis.attributes('data-hp-percent'))).toBeCloseTo((14 / 15) * 100);
    expect(Number(dorothy.attributes('data-hp-percent'))).toBe(100);
  });

  it('отдаёт гексу строку предмета только когда предмет есть', () => {
    const wrapper = mountRail();
    const [dorothy, anubis] = rowsOf(wrapper);

    expect(anubis.attributes('data-item')).toBe('');
    expect(dorothy.attributes('data-item')).not.toBe('');
  });

  it('отдаёт гексу счёт действий числами — их показывает пузырёк', () => {
    const wrapper = mountRail();
    const [dorothy, anubis] = rowsOf(wrapper);

    expect(anubis.attributes('data-action-left')).toBe('2');
    expect(anubis.attributes('data-action-total')).toBe('2');
    expect(dorothy.attributes('data-action-left')).toBe('');
    expect(dorothy.attributes('data-action-total')).toBe('');
  });

  it('показывает остаток действий: потратил действие — пузырёк стал 1/2', async () => {
    const wrapper = mountRail();

    session.actionsLeft.value = 1;
    await nextTick();

    const [dorothy, anubis] = rowsOf(wrapper);
    expect(anubis.attributes('data-action-left')).toBe('1');
    expect(dorothy.attributes('data-action-left')).toBe('');
  });

  it('отмечает убитого героя', () => {
    session.players.value = [
      { ...players[0], fighters: [hero('anubis-hero', 'Анубис', 0, 15)] },
      players[1],
    ];
    const wrapper = mountRail();

    expect(rowsOf(wrapper)[1].attributes('data-dead')).toBe('true');
  });

  it('держит панель карт над каждым гексом', () => {
    const wrapper = mountRail();
    const panels = wrapper.findAll('[data-piles]');

    expect(panels).toHaveLength(2);
    expect(panels.map(node => node.attributes('data-piles'))).toEqual(['dorothy', 'anubis']);
  });
});

describe('панель карт героя', () => {
  it('стоит над каждым гексом, показывая зоны руки, колоды и сброса', () => {
    const wrapper = mountRail();
    const panels = wrapper.findAll('[data-piles]');

    expect(panels.map(node => node.attributes('data-piles'))).toEqual(['dorothy', 'anubis']);
    expect(wrapper.findAll('[data-piles-open]')).toHaveLength(6);
  });

  it('открывает окно руки', async () => {
    const wrapper = mountRail();

    await wrapper.find('[data-piles="anubis"] [data-piles-open="hand"]').trigger('click');

    expect(openModal).toHaveBeenCalledWith('hand', { playerId: 'anubis' });
  });

  it('открывает сброс того героя, чья панель нажата', async () => {
    const wrapper = mountRail();

    await wrapper.find('[data-piles="dorothy"] [data-piles-open="discard"]').trigger('click');

    expect(openModal).toHaveBeenCalledWith('discard', { playerId: 'dorothy' });
  });

  it('открывает модалку героя по клику на гекс', async () => {
    const wrapper = mountRail();
    await rowsOf(wrapper)[1].trigger('click');

    expect(openModal).toHaveBeenCalledWith('heroDetails', 'anubis');
  });

  it('открывает профиль игрока по клику на метку бота или человека', async () => {
    const wrapper = mountRail();

    await wrapper.find('[data-hex-owner-token="human"]').trigger('click');
    expect(openModal).toHaveBeenLastCalledWith('profile', {
      seat: {
        playerId: 'anubis',
        control: 'human',
        hero: { id: 'anubis', name: 'Анубис', image: 'anubis-hero.png' },
      },
    });

    await wrapper.find('[data-hex-owner-token="ai"]').trigger('click');
    expect(openModal).toHaveBeenLastCalledWith('profile', {
      seat: {
        playerId: 'dorothy',
        control: 'ai',
        hero: { id: 'dorothy', name: 'Дороти', image: 'dorothy-hero.png' },
      },
    });
  });
});

describe('верхние действия', () => {
  const mountTop = (props = {}) => {
    const wrapper = mount(TopActions, {
      props,
      global: { stubs: { NuxtIcon: IconStub }, components: { Icon: IconStub } },
    });
    wrappers.push(wrapper);
    return wrapper;
  };

  const topButtons = wrapper => wrapper.findAll('button');

  it('открывает меню партии кнопкой настроек', async () => {
    const wrapper = mountTop();

    await topButtons(wrapper)[4].trigger('click');
    expect(openGameMenu).toHaveBeenCalled();
  });

  it('держит галку выключенной, пока движок не разрешает подтвердить', async () => {
    const wrapper = mountTop();
    const ok = () => topButtons(wrapper)[0];

    expect(ok().attributes('disabled')).toBeDefined();
    expect(ok().find('span.animate-pulse').exists()).toBe(false);

    session.okControl.value = { visible: true, enabled: true, label: 'Завершить битву' };
    await nextTick();

    expect(ok().attributes('disabled')).toBeUndefined();

    await ok().trigger('click');
    expect(onFinishAction).toHaveBeenCalled();
  });

  it('показывает выбранное перемещение выдвинутым слотом', async () => {
    const wrapper = mountTop();
    const move = () => topButtons(wrapper)[1];

    expect(move().attributes('aria-pressed')).toBe('false');

    session.movement.value = { source: null, bonus: 0, bonusUsed: false, card: null };
    await nextTick();

    expect(move().attributes('aria-pressed')).toBe('true');
  });

  it('переключает вид иконкой, а в компактном виде показывает выход из него', async () => {
    const wrapper = mountTop();
    await topButtons(wrapper)[2].trigger('click');
    expect(wrapper.emitted('toggle-view')).toHaveLength(1);

    const compact = mountTop({ compact: true });
    expect(topButtons(compact)[2].attributes('aria-pressed')).toBe('true');
  });
});

describe('рука без слайдера', () => {
  it('держит карты якорями перелётов, поднимает наведённую и разыгрывает кликом', async () => {
    playCard.mockClear();
    session.myHand.value = [
      { id: 'a', instanceId: 'h1', title: 'Суд молчит', type: 'attack', value: 4, bonus: 2 },
      { id: 'b', instanceId: 'h2', title: 'Взгляд', type: 'scheme', value: 2, bonus: 1 },
    ];

    const wrapper = mount(HandFan, { global: { components: { Icon: IconStub } } });
    wrappers.push(wrapper);

    const cards = wrapper.findAll('[data-hand-card]');
    expect(cards).toHaveLength(2);
    expect(cards.map(card => card.attributes('data-card-key'))).toEqual(['h1', 'h2']);

    await cards[0].trigger('click');
    await nextTick();

    expect(playCard).toHaveBeenCalledWith(session.myHand.value[0]);
  });
});

describe('рука: подтверждение сброса карты ради бонуса', () => {
  it('спрашивает подтверждение и играет карту только после ответа', async () => {
    playCard.mockClear();
    session.movement.value = { source: null, bonusUsed: false, bonus: 0 };
    session.myHand.value = [
      { id: 'a', instanceId: 'h1', title: 'Суд молчит', type: 'attack', value: 4, bonus: 2 },
    ];

    const wrapper = mount(HandFan, {
      attachTo: document.body,
      global: { components: { Icon: IconStub } },
    });
    wrappers.push(wrapper);

    await wrapper.find('[data-hand-card]').trigger('click');
    await nextTick();

    const { request } = useConfirm();
    expect(request.value?.keepHand).toBe(true);
    expect(playCard).not.toHaveBeenCalled();

    answerConfirm(true);
    await nextTick();

    expect(playCard).toHaveBeenCalledWith(session.myHand.value[0]);
  });
});
