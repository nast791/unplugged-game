// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, ref } from 'vue';

/**
 * Окно руки показывает карты **в том же порядке, что и рука на столе** (`HandFan`): окно — это крупный вид
 * руки, и пересортировка в нём заставляла бы игрока искать карту на новом месте. Порядок один на оба вида:
 * по типу (`CARD_TYPE_ORDER`), затем по значению (сильные первыми), затем по названию — его держит
 * `sortHandCards` из `useGameHelpers`.
 *
 * Второй режим окна — выбор карты из руки (`choiceHand`): карта вида «посмотрите руку противника и выберите
 * карту» открывает окно руки с настоящими картами, а клик по карте отмечает вариант (применяет общая кнопка).
 */
globalThis.computed = computed;
globalThis.ref = ref;

const hand = [
  { id: 'd', instanceId: 'c4', title: 'Щит', type: 'defense', value: 3, bonus: 1 },
  { id: 'b', instanceId: 'c2', title: 'Слепая ярость', type: 'attack', value: 4, bonus: 1 },
  { id: 'e', instanceId: 'c5', title: 'Обманный манёвр', type: 'effect', value: 2, bonus: 1 },
  { id: 'a', instanceId: 'c1', title: 'Залп', type: 'attack', value: 6, bonus: 2 },
  { id: 'c', instanceId: 'c3', title: 'Взять след', type: 'hybrid', value: 2, bonus: 2 },
];

const players = ref([
  {
    id: 'dorothy',
    order: 1,
    name: 'Игрок',
    hand,
    fighters: [{ id: 'dorothy-hero', type: 'hero', name: 'Дороти' }],
    lost: [],
  },
]);

const payload = ref({ playerId: 'dorothy' });
const you = ref('dorothy');
const combat = ref(null);
const targeting = ref(null);
const choiceHand = ref(null);
const choiceCount = ref(1);
const choicePicked = ref([]);
const choiceRequired = ref(false);
const choiceConfirmEnabled = ref(false);
const handLimitPick = ref(false);
const handLimitDiscardCount = ref(0);
const pickChoiceCard = vi.fn();
const discardHandCard = vi.fn();
const onChoiceClick = vi.fn();
const onFinishAction = vi.fn();
const openModal = vi.fn();
const closeModal = vi.fn();

vi.mock('~/composables/game/useGameSession.js', () => ({
  useGameSession: () => ({
    players,
    you,
    combat,
    targeting,
    choiceHand,
    choiceCount,
    choicePicked,
    choiceRequired,
    choiceConfirmEnabled,
    handLimitPick,
    handLimitDiscardCount,
    pickChoiceCard,
    discardHandCard,
    onChoiceClick,
    onFinishAction,
  }),
}));

vi.mock('~/composables/ui/useModal.js', () => ({
  useModalPayload: () => payload,
  openModal,
  closeModal,
}));

// Кнопка окна тянет конфиг приложения (`useUI` → `useAppConfig`), которого в тесте нет.
vi.mock('~/composables/ui/useUI', async importOriginal => {
  const actual = await importOriginal();
  const { computed } = await import('vue');
  return { ...actual, useUI: () => ({ styles: computed(() => ({})) }) };
});

// Окно-рамка: проверяем только карты, вид рамки рисует `CardsWindow`.
vi.mock('~/components/molecules/game/cards/CardsWindow.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'CardsWindow',
      props: { title: { type: String, default: '' }, status: { type: String, default: '' } },
      setup(props, { slots }) {
        return () =>
          h('div', { 'data-pile-window': props.title }, [
            slots.default?.(),
            props.status ? h('span', props.status) : null,
            slots.footer?.(),
          ]);
      },
    }),
  };
});

vi.mock('~/components/molecules/game/cards/Card.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'Card',
      props: {
        card: { type: Object, required: true },
        disabled: { type: Boolean, default: false },
      },
      setup(props) {
        return () =>
          h('div', {
            'data-card': String(props.card?.instanceId ?? props.card?.optionId ?? ''),
            'data-card-title': String(props.card?.title ?? ''),
            'data-card-text': String(props.card?.text ?? ''),
            'data-card-disabled': props.disabled ? 'yes' : 'no',
          });
      },
    }),
  };
});

const { sortHandCards } = await import('~/composables/game/useGameHelpers.js');
const HandWindow = (await import('~/components/molecules/game/cards/HandWindow.vue')).default;

const keysOf = wrapper => wrapper.findAll('[data-card]').map(node => node.attributes('data-card'));
const titlesOf = wrapper =>
  wrapper.findAll('[data-card]').map(node => node.attributes('data-card-title'));

const enemyCards = () => [
  {
    optionId: 'mirror_1',
    cardId: 'mirror_1',
    id: 'mirror',
    title: 'Клёв в темноте',
    type: 'attack',
    value: 3,
    bonus: 2,
    text: 'ПОСЛЕ БИТВЫ: Если ворона победила, посмотрите руку игрока из этой битвы и выберите из неё 1 карту — оппонент сбрасывает её.',
    zone: 'hand',
    ownerId: 'medusa',
  },
  {
    optionId: 'barrier_1',
    cardId: 'barrier_1',
    id: 'barrier',
    title: 'Хрустальный барьер',
    type: 'defense',
    value: 4,
    bonus: 1,
    text: 'ЗАЩИТА 4.',
    zone: 'hand',
    ownerId: 'medusa',
  },
];

beforeEach(() => {
  players.value = [
    {
      id: 'dorothy',
      order: 1,
      name: 'Игрок',
      hand,
      fighters: [{ id: 'dorothy-hero', type: 'hero', name: 'Дороти' }],
      lost: [],
    },
  ];
  payload.value = { playerId: 'dorothy' };
  you.value = 'dorothy';
  combat.value = null;
  targeting.value = null;
  choiceHand.value = null;
  choiceCount.value = 1;
  choicePicked.value = [];
  choiceRequired.value = false;
  choiceConfirmEnabled.value = false;
  handLimitPick.value = false;
  handLimitDiscardCount.value = 0;
  pickChoiceCard.mockReset();
  discardHandCard.mockReset();
  onChoiceClick.mockClear();
  onFinishAction.mockClear();
  openModal.mockClear();
  closeModal.mockClear();
});

describe('окно руки', () => {
  it('сортирует карты как рука на столе: по типу, затем по значению, затем по названию', () => {
    expect(sortHandCards(hand).map(card => card.instanceId)).toEqual([
      'c1',
      'c2',
      'c4',
      'c3',
      'c5',
    ]);
  });

  it('не мутирует исходный список карт', () => {
    const source = [...hand];
    sortHandCards(source);
    expect(source.map(card => card.instanceId)).toEqual(['c4', 'c2', 'c5', 'c1', 'c3']);
  });

  it('рисует карты руки в порядке руки на столе', () => {
    const wrapper = mount(HandWindow);
    expect(keysOf(wrapper)).toEqual(['c1', 'c2', 'c4', 'c3', 'c5']);
  });

  it('подписывает окно именем героя', () => {
    const wrapper = mount(HandWindow);
    expect(wrapper.find('[data-pile-window]').attributes('data-pile-window')).toBe('Рука: Дороти');
  });

  it('пишет подсказку, когда рука закрыта от игрока', () => {
    players.value = [{ id: 'dorothy', order: 1, name: 'Игрок', hand: [], fighters: [], lost: [] }];
    const wrapper = mount(HandWindow);
    expect(keysOf(wrapper)).toEqual([]);
    expect(wrapper.text()).toContain('скрыты от вас');
  });
});

describe('окно руки выбирает карту из руки', () => {
  it('показывает карты чужой руки целиком: название, текст и само окно открывается само', () => {
    choiceHand.value = { playerId: 'medusa', name: 'Медуза', cards: enemyCards() };
    const wrapper = mount(HandWindow);

    expect(titlesOf(wrapper)).toEqual(['Клёв в темноте', 'Хрустальный барьер']);
    expect(wrapper.find('[data-pile-window]').attributes('data-pile-window')).toBe('Рука: Медуза');
    // карта, которую выбирают, не выглядит закрытой: замок рисуют только недоступным
    expect(
      wrapper.findAll('[data-card]').map(node => node.attributes('data-card-disabled')),
    ).toEqual(['no', 'no']);
    // окно руки открывается само — игроку не нужно искать его в панели
    expect(openModal).toHaveBeenCalledWith('hand', { playerId: 'medusa', picking: true });
  });

  it('клик по карте отмечает вариант, кнопка окна подтверждает выбор', async () => {
    choiceHand.value = { playerId: 'medusa', name: 'Медуза', cards: enemyCards() };
    const wrapper = mount(HandWindow);
    const confirm = () => wrapper.find('[data-hand-choice-ok]');

    expect(confirm().attributes('disabled')).toBeDefined();

    await wrapper.findAll('[data-hand-choice]')[1].trigger('click');
    expect(pickChoiceCard).not.toHaveBeenCalled();
    expect(confirm().attributes('disabled')).toBeUndefined();
    expect(confirm().text()).toBe('Подтвердить');

    await confirm().trigger('click');
    expect(pickChoiceCard).toHaveBeenCalledTimes(1);
    expect(pickChoiceCard.mock.calls[0][0].optionId).toBe('barrier_1');
  });

  it('окно закрывается само, когда выбор из руки закончен', async () => {
    choiceHand.value = { playerId: 'medusa', name: 'Медуза', cards: enemyCards() };
    mount(HandWindow);
    expect(openModal).toHaveBeenCalled();

    choiceHand.value = null;
    await nextTick();

    expect(closeModal).toHaveBeenCalledWith('hand');
  });

  it('в паузе боя клик только отмечает карту: сбрасывает её кнопка «Подтвердить»', async () => {
    choiceHand.value = { playerId: 'medusa', name: 'Медуза', cards: enemyCards() };
    combat.value = { choice: { playerId: 'medusa', source: 'mirror_1', effect: 'discard' } };
    const wrapper = mount(HandWindow);
    const first = wrapper.findAll('[data-hand-choice]')[0];
    const confirm = () => wrapper.find('[data-hand-choice-ok]');

    expect(confirm().attributes('disabled')).toBeDefined();

    await first.trigger('click');
    expect(pickChoiceCard).not.toHaveBeenCalled();
    expect(confirm().attributes('disabled')).toBeUndefined();

    await confirm().trigger('click');
    expect(pickChoiceCard).toHaveBeenCalledTimes(1);
    expect(pickChoiceCard.mock.calls[0][0].optionId).toBe('mirror_1');
  });

  it('говорит, кто выбирает карту из руки и что с ней станет', () => {
    players.value = [
      ...players.value,
      {
        id: 'medusa',
        order: 2,
        name: 'Игрок 2',
        hand: enemyCards(),
        fighters: [{ id: 'medusa-hero', type: 'hero', name: 'Медуза' }],
        lost: [],
      },
    ];
    choiceHand.value = { playerId: 'medusa', name: 'Медуза', cards: enemyCards() };
    combat.value = { choice: { playerId: 'medusa', source: 'mirror_1', effect: 'discard' } };
    const wrapper = mount(HandWindow);
    expect(wrapper.text()).toContain('Медуза выбирает карту из руки');
    expect(wrapper.text()).toContain('она уйдёт в свой сброс');
  });

  it('и своего выбора тоже подписывает героем, а не словом «Вы»', () => {
    choiceHand.value = { playerId: 'dorothy', name: 'Дороти', cards: enemyCards() };
    combat.value = { choice: { playerId: 'dorothy', source: 'mirror_1', effect: 'discard' } };
    const wrapper = mount(HandWindow);

    expect(wrapper.text()).toContain('Дороти выбирает карту из руки');
    expect(wrapper.text()).not.toContain('Вы выбирает');
  });

  it('выбор карты колоды или сброса открывает то же окно с настоящими картами', async () => {
    const top = [
      {
        optionId: 'top_1',
        cardId: 'top_1',
        id: 'top_1',
        title: 'Кара стража',
        type: 'effect',
        value: 0,
        bonus: 2,
        text: 'ВОЗЬМИТЕ КАРТУ В РУКУ.',
        zone: 'deck',
        ownerId: 'dorothy',
      },
      {
        optionId: 'top_2',
        cardId: 'top_2',
        id: 'top_2',
        title: 'Путь на закат',
        type: 'effect',
        value: 0,
        bonus: 1,
        text: 'ПОСЛЕ БИТВЫ: передвиньте бойца.',
        zone: 'deck',
        ownerId: 'dorothy',
      },
    ];
    choiceHand.value = { zone: 'deck', playerId: 'dorothy', name: 'Дороти', cards: top };
    targeting.value = { kind: 'options', count: 1, required: true, playerId: 'dorothy' };
    const wrapper = mount(HandWindow);

    // окно колоды, а не список строк: видно название и текст каждой карты
    expect(wrapper.find('[data-pile-window]').attributes('data-pile-window')).toBe(
      'Колода: Дороти',
    );
    expect(titlesOf(wrapper)).toEqual(['Кара стража', 'Путь на закат']);
    expect(wrapper.text()).toContain('Дороти выбирает карту из колоды');
    // место карты названо в начале строки: дальше только её судьба и адресат, без повтора «это карта колоды»
    expect(wrapper.text()).toContain('— она уйдёт в свою руку');

    await wrapper.findAll('[data-hand-choice]')[1].trigger('click');
    await wrapper.find('[data-hand-choice-ok]').trigger('click');
    expect(pickChoiceCard).toHaveBeenCalledTimes(1);
    expect(pickChoiceCard.mock.calls[0][0].optionId).toBe('top_2');
    // окно вариантов подтверждают тем же нажатием: отметка + «Подтвердить» — одно действие
    expect(onFinishAction).toHaveBeenCalled();
  });

  it('выбор одной карты: клик по другой переносит отметку без снятия прежней', async () => {
    const top = ['top_1', 'top_2'].map((id, index) => ({
      optionId: id,
      cardId: id,
      id,
      title: `Верх ${index + 1}`,
      type: 'effect',
      value: 0,
      bonus: 1,
      text: 'ВОЗЬМИТЕ КАРТУ В РУКУ.',
      zone: 'deck',
      ownerId: 'dorothy',
    }));
    choiceHand.value = { zone: 'deck', playerId: 'dorothy', name: 'Дороти', cards: top };
    targeting.value = { kind: 'options', count: 1, required: true, playerId: 'dorothy' };
    const wrapper = mount(HandWindow);
    const choices = wrapper.findAll('[data-hand-choice]');

    await choices[1].trigger('click');
    expect(choices[1].classes()).toContain('ring-gold-light');
    expect(choices[1].classes()).not.toContain('ring-accent');

    await choices[0].trigger('click');
    expect(choices[0].classes()).toContain('ring-gold-light');
    expect(choices[1].classes()).not.toContain('ring-gold-light');

    await wrapper.find('[data-hand-choice-ok]').trigger('click');
    await flushPromises();
    expect(pickChoiceCard).toHaveBeenCalledTimes(1);
    expect(pickChoiceCard.mock.calls[0][0].optionId).toBe('top_1');
    expect(onFinishAction).toHaveBeenCalled();
  });

  it('окно колоды на две карты: отмечает две карты и применяет их одной кнопкой', async () => {
    const top = ['top_1', 'top_2', 'top_3'].map((id, index) => ({
      optionId: id,
      cardId: id,
      id,
      title: `Верх ${index + 1}`,
      type: 'attack',
      value: 5 - index,
      bonus: 1,
      zone: 'deck',
      ownerId: 'dorothy',
    }));
    choiceHand.value = { zone: 'deck', playerId: 'dorothy', name: 'Дороти', cards: top };
    targeting.value = {
      kind: 'options',
      count: 2,
      required: true,
      playerId: 'dorothy',
      picked: null,
    };
    choiceCount.value = 2;
    choiceRequired.value = true;
    const wrapper = mount(HandWindow);
    const confirm = () => wrapper.find('[data-hand-choice-ok]');
    const cards = wrapper.findAll('[data-hand-choice]');

    expect(confirm().attributes('disabled')).toBeDefined();
    expect(confirm().text()).toBe('Выберите 2 карты');

    await cards[0].trigger('click');
    expect(pickChoiceCard).not.toHaveBeenCalled();
    expect(confirm().attributes('disabled')).toBeDefined();
    expect(confirm().text()).toBe('Выберите ещё 1');
    expect(wrapper.text()).toContain('Выбрано 1 из 2');

    await cards[1].trigger('click');
    expect(confirm().attributes('disabled')).toBeUndefined();
    expect(confirm().text()).toBe('Подтвердить');
    expect(wrapper.text()).toContain('Выбрано 2 из 2');

    await confirm().trigger('click');
    await flushPromises();
    expect(pickChoiceCard).toHaveBeenCalledTimes(2);
    expect(pickChoiceCard.mock.calls.map(call => call[0].optionId)).toEqual(['top_1', 'top_2']);
    expect(onFinishAction).toHaveBeenCalledTimes(1);
  });

  it('подтверждение двух карт не показывает промежуточное «выбрано 1»', async () => {
    const top = ['top_1', 'top_2'].map(id => ({
      optionId: id,
      cardId: id,
      id,
      title: id,
      type: 'attack',
      value: 5,
      bonus: 1,
      zone: 'deck',
      ownerId: 'dorothy',
    }));
    choiceHand.value = { zone: 'deck', playerId: 'dorothy', name: 'Дороти', cards: top };
    choiceCount.value = 2;
    choiceRequired.value = true;
    targeting.value = { kind: 'options', count: 2, required: true, playerId: 'dorothy' };
    const wrapper = mount(HandWindow);
    const cards = wrapper.findAll('[data-hand-choice]');
    await cards[0].trigger('click');
    await cards[1].trigger('click');
    const confirm = wrapper.find('[data-hand-choice-ok]');
    const pending = [];
    // движок подтверждает карты по одной: пусть первая уже долетела, а вторая ещё в пути
    pickChoiceCard.mockImplementation(card => new Promise(resolve => {
      pending.push(() => {
        choicePicked.value = [...choicePicked.value, String(card.optionId)];
        resolve();
      });
    }));

    await confirm.trigger('click');
    expect(pending).toHaveLength(1);
    expect(confirm.text()).toBe('Подтвердить');
    expect(wrapper.text()).toContain('Выбрано 2 из 2');
    expect(wrapper.text()).not.toContain('Выбрано 1 из 2');

    pending.shift()();
    await flushPromises();
    expect(pending).toHaveLength(1);
    expect(confirm.text()).toBe('Подтвердить');
    expect(wrapper.text()).toContain('Выбрано 2 из 2');
    expect(wrapper.text()).not.toContain('Выбрано 1 из 2');

    pending.shift()();
    await flushPromises();
    expect(pickChoiceCard).toHaveBeenCalledTimes(2);
    expect(onFinishAction).toHaveBeenCalledTimes(1);
  });

  it('выбор из чужой зоны называет адресата: карту берёт выбравший', () => {
    players.value = [
      ...players.value,
      {
        id: 'ifrit',
        order: 2,
        name: 'Игрок 2',
        hand: [],
        fighters: [{ id: 'ifrit-hero', type: 'hero', name: 'Ифрит' }],
        lost: [],
      },
    ];
    const top = [
      {
        optionId: 'top_1',
        cardId: 'top_1',
        id: 'top_1',
        title: 'Кара стража',
        type: 'effect',
        value: 0,
        bonus: 2,
        zone: 'deck',
        ownerId: 'dorothy',
      },
    ];
    // воровство: колода Дороти, а выбирает Ифрит — карта уйдёт в руку выбравшему, а не владелице колоды
    choiceHand.value = { zone: 'deck', playerId: 'dorothy', name: 'Дороти', cards: top };
    targeting.value = { kind: 'options', count: 1, required: true, playerId: 'ifrit' };
    const wrapper = mount(HandWindow);

    expect(wrapper.find('[data-pile-window]').attributes('data-pile-window')).toBe(
      'Колода: Дороти',
    );
    expect(wrapper.text()).toContain('Ифрит выбирает карту из колоды');
    expect(wrapper.text()).toContain('— она уйдёт в руку выбравшего');
  });
});

/**
 * Переполненная рука держит конец хода (`shared/phases/handLimit.js`): окно руки открывается само,
 * выбор идёт отметками, а отправляет его общая кнопка «Подтвердить».
 */
describe('окно руки при переполненной руке', () => {
  it('открывается само, даёт выбрать все лишние карты и отправляет их по «Подтвердить»', async () => {
    handLimitPick.value = true;
    handLimitDiscardCount.value = 2;
    const wrapper = mount(HandWindow);
    const confirm = () => wrapper.find('[data-hand-choice-ok]');

    expect(openModal).toHaveBeenCalledWith('hand', { playerId: 'dorothy', picking: true });
    expect(wrapper.find('[data-pile-window]').attributes('data-pile-window')).toBe('Рука: Дороти');
    expect(wrapper.text()).toContain('Дороти выбирает карту из руки');
    expect(wrapper.text()).toContain('она уйдёт в свой сброс');
    expect(confirm().exists()).toBe(true);
    expect(confirm().attributes('disabled')).toBeDefined();
    expect(confirm().text()).toBe('Выберите 2 карты');

    const cards = wrapper.findAll('[data-hand-choice]');
    await cards[0].trigger('click');
    expect(discardHandCard).not.toHaveBeenCalled();
    expect(confirm().attributes('disabled')).toBeDefined();
    expect(confirm().text()).toBe('Выберите ещё 1');

    await cards[1].trigger('click');
    expect(confirm().attributes('disabled')).toBeUndefined();
    expect(confirm().text()).toBe('Подтвердить');

    await confirm().trigger('click');
    await flushPromises();

    expect(discardHandCard).toHaveBeenCalledTimes(2);
    expect(discardHandCard.mock.calls.map(call => call[0].instanceId)).toEqual(['c1', 'c2']);
    expect(pickChoiceCard).not.toHaveBeenCalled();
  });

  it('закрывается, когда рука влезла в лимит', async () => {
    handLimitPick.value = true;
    mount(HandWindow);
    expect(openModal).toHaveBeenCalled();

    handLimitPick.value = false;
    await nextTick();

    expect(closeModal).toHaveBeenCalledWith('hand');
  });

  it('чужую стопку, открытую вручную в это время, сброс не трогает', async () => {
    players.value = [
      ...players.value,
      {
        id: 'medusa',
        order: 2,
        name: 'Игрок 2',
        hand: [],
        fighters: [{ id: 'medusa-hero', type: 'hero', name: 'Медуза' }],
        lost: [],
      },
    ];
    handLimitPick.value = true;
    payload.value = { playerId: 'medusa' };
    const wrapper = mount(HandWindow);

    expect(wrapper.find('[data-pile-window]').attributes('data-pile-window')).toBe('Рука: Медуза');
    // это просмотр чужой руки, а не сброс: ни строки внизу, ни клика по картам
    expect(wrapper.find('[data-hand-choice]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('она уйдёт в свой сброс');
  });
});
