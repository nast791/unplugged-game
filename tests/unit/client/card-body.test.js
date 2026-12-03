// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h } from 'vue';

/**
 * Молекула нижней части карты: заголовок, текст, варианты свойства, владелец и число копий.
 * Свёрнутый арт прибавляет отступ сверху — этим Card и передаёт своё состояние.
 */
globalThis.computed = computed;

vi.mock('~/components/atoms/AScroll.vue', () => ({
  default: defineComponent({
    name: 'AScroll',
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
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

vi.mock('~/composables/game/useGameSession.js', () => ({
  useGameSession: () => ({ cardFighterLabel: () => 'Анубис' }),
}));

const { default: CardBody } = await import('~/components/molecules/game/cards/CardBody.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const card = {
  title: 'Распутье',
  text: 'ПОСЛЕ БИТВЫ: Выберите одно свойство',
  quantity: 2,
  options: [
    { id: 'heal', text: 'Восстановите Дороти 2 здоровья.' },
    { id: 'draw', text: 'Возьмите 1 карту.' },
  ],
};

const mountBody = (props = {}) =>
  mount(CardBody, {
    props: { card, ...props },
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
  });

describe('молекула CardBody', () => {
  it('рисует заголовок, текст, список вариантов и владельца с копиями', () => {
    const wrapper = mountBody();

    expect(wrapper.find('p').text()).toBe('Распутье');
    expect(wrapper.text()).toContain('ПОСЛЕ БИТВЫ');
    expect(wrapper.text()).toContain('Восстановите Дороти 2 здоровья.');
    expect(wrapper.text()).toContain('Возьмите 1 карту.');
    // варианты на карте — список с точкой, а не кнопки
    expect(wrapper.findAll('li')).toHaveLength(2);
    expect(wrapper.find('button').exists()).toBe(false);
    expect(wrapper.text()).toContain('Анубис');
    expect(wrapper.text()).toContain('×2');
  });

  it('в подробном виде заголовок мельче', () => {
    expect(mountBody().find('p').classes()).toContain('text-15');
    expect(mountBody({ mode: 'detail' }).find('p').classes()).toContain('text-13');
  });

  it('свёрнутый арт освобождает место сверху', () => {
    expect(mountBody({ collapsed: true }).classes()).toContain('pt-36');
    expect(mountBody().classes()).toContain('pt-8');
  });
});
