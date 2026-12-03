// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h } from 'vue';

/**
 * Молекула данных карты без арта: кружок типа, число, теги, замок и ноги усиления — то, что остаётся
 * видимым, когда картинка свёрнута. Сама ничего не решает: данные приходят из карты.
 */
globalThis.computed = computed;

vi.mock('~/components/atoms/ATooltip.vue', () => ({
  default: defineComponent({
    name: 'ATooltip',
    props: { text: { type: String, default: '' } },
    setup:
      (props, { slots }) =>
      () =>
        h('div', { 'data-tooltip': props.text }, slots.default?.()),
  }),
}));

vi.mock('~/svg/game/move.svg', () => ({
  default: defineComponent({
    name: 'MoveIcon',
    setup: () => () => h('i', { 'data-icon': 'move' }),
  }),
}));

const { default: CardData } = await import('~/components/molecules/game/cards/CardData.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const card = { type: 'attack', value: 4, tags: ['scales'] };

const mountData = (props = {}) =>
  mount(CardData, {
    props: { card, ...props },
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
  });

describe('молекула CardData', () => {
  it('держит кружок типа, число и тег в левом верхнем углу карты', () => {
    const wrapper = mountData();
    const row = wrapper.find('[data-card-detail-value]');

    expect(row.classes()).toEqual(expect.arrayContaining(['absolute', 'top-8', 'left-12']));
    expect(row.find('[data-card-type-dot]').exists()).toBe(true);
    expect(row.text()).toContain('4');
    expect(row.find('[data-card-tag="scales"] [data-icon]').attributes('data-icon')).toBe(
      'lucide:scale',
    );
  });

  it('берёт значение из пропа и красит золотом, когда оно изменилось', () => {
    const wrapper = mountData({ value: 6, valueChanged: true });

    expect(wrapper.find('[data-card-detail-value]').text()).toContain('6');
    expect(wrapper.find('.text-gold').exists()).toBe(true);
  });

  it('для карты без числа оставляет только кружок типа', () => {
    const wrapper = mountData({ card: { type: 'effect', value: null, tags: [] } });

    expect(wrapper.find('[data-card-detail-value]').text()).toBe('');
    expect(wrapper.find('[data-card-type-dot]').exists()).toBe(true);
  });

  it('замок и ноги усиления взаимоисключающие', () => {
    const locked = mountData({ disabled: true });
    expect(locked.find('[data-card-disabled] [data-icon]').attributes('data-icon')).toBe(
      'lucide:lock',
    );
    expect(locked.find('[data-card-boost]').exists()).toBe(false);

    const boosted = mountData({ boost: true });
    expect(boosted.find('[data-card-boost] [data-icon]').attributes('data-icon')).toBe('move');
    expect(boosted.find('[data-card-disabled]').exists()).toBe(false);
  });
});
