// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Вкладка «Колода»: статистика, четыре столбца по типам, игровая молекула `Card` внутри и фильтры,
 * которые пересобирают выдачу. Сама панель фильтров проверяется отдельно (`hero-deck-filters.test.js`).
 */
vi.mock('~/components/molecules/game/cards/Card.vue', () => ({
  default: defineComponent({
    name: 'Card',
    props: {
      card: { type: Object, required: true },
      ownerLabel: { type: String, default: '' },
    },
    setup(props) {
      return () =>
        h('div', { 'data-deck-card': props.card.id, 'data-owner': props.ownerLabel }, props.card.id);
    },
  }),
}));

vi.mock('~/components/atoms/APicture.vue', () => ({
  default: defineComponent({
    name: 'APicture',
    props: {
      src: { type: String, default: '' },
      alt: { type: String, default: '' },
    },
    setup(props) {
      return () => h('img', { 'data-picture': props.src, alt: props.alt });
    },
  }),
}));

vi.mock('~/components/atoms/AButton.vue', () => ({
  default: defineComponent({
    name: 'AButton',
    emits: ['click'],
    setup(_, { slots, emit, attrs }) {
      return () =>
        h(
          'button',
          { ...attrs, type: 'button', onClick: () => emit('click') },
          slots.default?.(),
        );
    },
  }),
}));

vi.mock('~/composables/api/terrains.js', () => ({
  useTerrains: () => ({ nameOf: id => ({ ice: 'Лёд' })[id] ?? id }),
}));

vi.mock('~/composables/api/statuses.js', () => ({
  useStatuses: () => ({
    statusOf: id => ({ frozen: { title: 'Заморозка' } })[id] ?? null,
  }),
}));

vi.mock('~/composables/ui/useUI', () => ({
  useUI: () => ({ styles: { panel_frame: 'panel-frame', panel_body: 'panel-body' } }),
}));

const { default: HeroDeckTab } =
  await import('../../../app/components/molecules/heroes/HeroDeckTab.vue');

const CARD = (id, type, extra = {}) => ({
  id,
  title: id,
  type,
  value: 2,
  bonus: 1,
  text: 'Текст',
  quantity: 1,
  fighter: 'snow-queen',
  tags: [],
  terrains: [],
  statuses: [],
  ...extra,
});

const HERO = {
  tags: [{ id: 'shard', name: 'Осколки' }],
  fighters: [{ id: 'snow-queen', name: 'Снежная королева', type: 'hero' }],
  cards: [
    CARD('a1', 'attack', { tags: ['shard'] }),
    CARD('d1', 'defense', { terrains: ['ice'] }),
    CARD('h1', 'hybrid', { tags: ['shard'] }),
    CARD('e1', 'effect', { statuses: ['frozen'], fighter: 'any' }),
  ],
};


const CheckboxStub = defineComponent({
  name: 'ACheckbox',
  props: {
    modelValue: { type: Boolean, default: false },
    ui: { type: Object, default: () => ({}) },
  },
  emits: ['update:model-value'],
  setup(props, { slots, emit }) {
    return () =>
      h(
        'label',
        {
          'data-deck-row': '',
          'aria-pressed': props.modelValue ? 'true' : 'false',
          onClick: () => emit('update:model-value', !props.modelValue),
        },
        slots.default?.(),
      );
  },
});


const ScrollStub = defineComponent({
  name: 'AScroll',
  setup(_, { slots }) {
    return () => h('div', slots.default?.());
  },
});

const mountTab = hero =>
  mount(HeroDeckTab, {
    props: { hero: hero ?? HERO },
    global: { stubs: { AScroll: ScrollStub, ACheckbox: CheckboxStub  } },
  });
const deckCards = wrapper => wrapper.findAll('[data-deck-card]');

const pickFilter = (wrapper, text) =>
  wrapper
    .findAll('[data-deck-row]')
    .find(row => row.text().includes(text))
    .trigger('click');

describe('вкладка «Колода» карточки героя', () => {
  it('показывает игровые карты в четырёх столбцах по типам и статистику', () => {
    const wrapper = mountTab();

    expect(deckCards(wrapper)).toHaveLength(4);
    expect(wrapper.text()).toContain('Всего карт');
    // 4 копии: 2 атаки+гибрид (атака 2) и защита+гибрид (защита 2)
    expect(wrapper.text()).toContain('Средняя атака');
    expect(wrapper.text()).toContain('Средняя защита');
  });

  it('подпись владельца берётся из пака, у «любой» — «Любой»', () => {
    const owners = deckCards(mountTab()).map(card => card.attributes('data-owner'));

    expect(owners).toContain('Снежная королева');
    expect(owners).toContain('Любой');
  });

  it('фильтр по тегу оставляет только его карты, сброс возвращает все', async () => {
    const wrapper = mountTab();
    const tagButton = wrapper
      .findAll('[data-deck-row]')
      .find(row => row.text().includes('Осколки'));

    await tagButton.trigger('click');
    expect(deckCards(wrapper).map(card => card.attributes('data-deck-card'))).toEqual(['a1', 'h1']);

    await wrapper.find('[data-deck-reset]').trigger('click');
    expect(deckCards(wrapper)).toHaveLength(4);
  });

  it('фильтры — чекбоксы: тип и тег складываются по «И», внутри группы — по «ИЛИ»', async () => {
    const wrapper = mountTab();
    const click = text =>
      wrapper
        .findAll('[data-deck-row]')
        .find(row => row.text().includes(text))
        .trigger('click');

    await click('Атака');
    await click('Защита');
    expect(deckCards(wrapper).map(card => card.attributes('data-deck-card'))).toEqual([
      'a1',
      'd1',
    ]);

    await click('Осколки');
    expect(deckCards(wrapper).map(card => card.attributes('data-deck-card'))).toEqual(['a1']);
  });

  it('фильтр по бойцу: герой и «Любой» раздельно', async () => {
    const wrapper = mountTab();
    expect(wrapper.text()).toContain('Бойцы');

    const anyButton = wrapper
      .findAll('[data-deck-row]')
      .find(row => row.text().includes('Любой'));
    await anyButton.trigger('click');

    expect(deckCards(wrapper).map(card => card.attributes('data-deck-card'))).toEqual(['e1']);
  });

  it('фильтр по земле и статусу использует человеческие названия палитр', async () => {
    const wrapper = mountTab();

    expect(wrapper.text()).toContain('Лёд');
    expect(wrapper.text()).toContain('Заморозка');

    const terrain = wrapper
      .findAll('[data-deck-row]')
      .find(row => row.text().includes('Лёд'));
    await terrain.trigger('click');
    expect(deckCards(wrapper).map(card => card.attributes('data-deck-card'))).toEqual(['d1']);
  });

  it('пустая выдача фильтров показывает заглушку и сбрасывает фильтры', async () => {
    const wrapper = mountTab();

    await pickFilter(wrapper, 'Атака');
    await pickFilter(wrapper, 'Заморозка');

    expect(deckCards(wrapper)).toHaveLength(0);
    const empty = wrapper.find('[data-deck-empty]');
    expect(empty.exists()).toBe(true);
    expect(empty.text()).toContain('Карты не найдены');
    expect(empty.text()).toContain('По выбранным фильтрам нет подходящих карт');

    await empty.find('[data-deck-empty-reset]').trigger('click');
    expect(deckCards(wrapper)).toHaveLength(4);
  });

  it('рубашка заглушки берётся из картинки пака', async () => {
    const wrapper = mountTab({
      ...HERO,
      cardBack: '/api/content/heroes/dorothy/images/card-back.webp',
    });

    await pickFilter(wrapper, 'Атака');
    await pickFilter(wrapper, 'Заморозка');

    expect(wrapper.find('[data-picture]').attributes('data-picture')).toContain('card-back.webp');
  });

  it('при смене героя фильтры сбрасываются', async () => {
    const wrapper = mountTab();

    await pickFilter(wrapper, 'Осколки');
    expect(deckCards(wrapper)).toHaveLength(2);

    await wrapper.setProps({ hero: { ...HERO, id: 'ifrit' } });
    expect(deckCards(wrapper)).toHaveLength(4);
  });
});
