// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Молекула одного флажка карточки героя: иконка и число под ней, при наведении — подсказка.
 * На витрине число фиксированное, в партии приходит текущее; изменившееся число выделяется цветом.
 */
vi.mock('~/composables/ui/useUI', () => ({
  useUI: () => ({
    styles: {
      flag_wrap: 'flag-wrap',
      flag_top_shadow: 'flag-top-shadow',
      flag_shadow: 'flag-shadow',
      flag_frame: 'flag-frame',
      flag_body: 'flag-body',
      flag_sheen: 'flag-sheen',
      icon: 'icon',
      value: 'value',
      value_down: 'value-down',
      value_up: 'value-up',
    },
  }),
}));

const { default: HeroFlag } = await import('../../../app/components/molecules/heroes/HeroFlag.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const TooltipStub = defineComponent({
  name: 'ATooltip',
  props: {
    text: { type: String, default: '' },
    disabled: { type: Boolean, default: false },
    side: { type: String, default: '' },
  },
  setup(_props, { slots }) {
    return () => h('div', { 'data-tooltip': '' }, slots.default?.());
  },
});

const mountFlag = props =>
  mount(HeroFlag, {
    props: {
      icon: 'mdi:flash',
      label: 'Лимит действий',
      value: 2,
      base: 2,
      changed: false,
      hint: 'Лимит действий: сколько действий можно объявить за ход',
      ...props,
    },
    global: { stubs: { ATooltip: TooltipStub, Icon: IconStub, NuxtIcon: IconStub } },
  });

describe('молекула HeroFlag', () => {
  it('рисует иконку и число, подпись собирается из label и value', () => {
    const wrapper = mountFlag();

    expect(wrapper.find('[role="img"]').attributes('aria-label')).toBe('Лимит действий: 2');
    expect(wrapper.find('[data-icon]').attributes('data-icon')).toBe('mdi:flash');
    expect(wrapper.find('.value').text()).toBe('2');
  });

  it('подсказка уходит в атом тултипа, без текста он выключен', () => {
    expect(mountFlag().findComponent(TooltipStub).props('text')).toBe(
      'Лимит действий: сколько действий можно объявить за ход',
    );
    expect(mountFlag().findComponent(TooltipStub).props('disabled')).toBe(false);
    expect(mountFlag({ hint: '' }).findComponent(TooltipStub).props('disabled')).toBe(true);
  });

  it('неизменённое число без цветового тона', () => {
    const wrapper = mountFlag();

    expect(wrapper.find('.value').classes()).not.toContain('value-down');
    expect(wrapper.find('.value').classes()).not.toContain('value-up');
  });

  it('изменённое число подсвечивается: меньше — красным, больше — зелёным', () => {
    const lower = mountFlag({ value: 1, base: 2, changed: true });
    expect(lower.find('.value').classes()).toContain('value-down');

    const higher = mountFlag({ value: 4, base: 2, changed: true });
    expect(higher.find('.value').classes()).toContain('value-up');
  });
});
