// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h } from 'vue';

/**
 * Молекула арта карты: картинка, плашка типа со значением и тегами, ромб бонуса, замок/ноги усиления.
 * Свёрнутое состояние (`collapsed`) убирает плашку и пометки, оставляя контейнер нулевой высоты.
 */
globalThis.computed = computed;

vi.mock('~/components/atoms/APicture.vue', () => ({
  default: defineComponent({
    name: 'APicture',
    props: { src: { type: String, default: '' }, alt: { type: String, default: '' } },
    setup: props => () => h('i', { 'data-picture': props.src }),
  }),
}));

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

const { default: CardArt } = await import('~/components/molecules/game/cards/CardArt.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const card = {
  title: 'Печать Маат',
  type: 'attack',
  value: 4,
  tags: ['scales'],
  art: '/images/cards/anubis_03.webp',
  bonus: 2,
};

const mountArt = (props = {}) =>
  mount(CardArt, {
    props: { card, ...props },
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
  });

describe('молекула CardArt', () => {
  it('рисует арт, плашку типа со значением и тегом', () => {
    const wrapper = mountArt();

    expect(wrapper.find('[data-picture]').attributes('data-picture')).toBe(card.art);
    expect(wrapper.find('[data-card-plate]').exists()).toBe(true);
    expect(wrapper.find('[data-card-plate]').text()).toContain('4');
    expect(wrapper.find('[data-card-tag="scales"]').exists()).toBe(true);
    expect(wrapper.find('[data-card-art]').classes()).toContain('h-[48%]');
  });

  it('показывает бонус и замок/ноги усиления на арте', () => {
    const locked = mountArt({ disabled: true });
    expect(locked.find('[data-card-art]').text()).toContain('2');
    expect(locked.find('[data-icon="lucide:lock"]').exists()).toBe(true);
    expect(locked.find('[data-icon="move"]').exists()).toBe(false);

    const boosted = mountArt({ boost: true });
    expect(boosted.find('[data-icon="move"]').exists()).toBe(true);
    expect(boosted.find('[data-icon="lucide:lock"]').exists()).toBe(false);
  });

  it('свёрнутый арт оставляет контейнер нулевой высоты без плашки', () => {
    const wrapper = mountArt({ collapsed: true });

    expect(wrapper.find('[data-card-art]').classes()).toContain('h-0');
    expect(wrapper.find('[data-card-plate]').exists()).toBe(false);
    expect(wrapper.find('[data-card-tag="scales"]').exists()).toBe(false);
  });
});
