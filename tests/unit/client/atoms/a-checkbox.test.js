// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: ACheckbox } = await import('~/components/atoms/ACheckbox.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const mountCheckbox = options =>
  mount(ACheckbox, {
    ...options,
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
  });

describe('ACheckbox', () => {
  it('показывает подпись и состояние, клик меняет модель', async () => {
    const wrapper = mountCheckbox({
      props: { label: 'Согласен', modelValue: false },
    });
    const checkbox = wrapper.find('[role="checkbox"]');

    expect(wrapper.text()).toContain('Согласен');
    expect(checkbox.attributes('aria-checked')).toBe('false');

    await checkbox.trigger('click');

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([true]);
  });

  it('содержимое можно передать слотом', () => {
    const wrapper = mountCheckbox({
      slots: { default: () => h('span', 'Свой текст') },
    });

    expect(wrapper.text()).toContain('Свой текст');
    expect(wrapper.find('[role="checkbox"]').attributes('aria-checked')).toBe('false');
  });

  it('disabled отключает чекбокс', () => {
    const wrapper = mountCheckbox({
      props: { label: 'Недоступно', disabled: true },
    });

    expect(wrapper.find('[role="checkbox"]').attributes('disabled')).toBeDefined();
  });
});
