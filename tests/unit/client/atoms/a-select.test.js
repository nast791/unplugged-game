// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: ASelect } = await import('~/components/atoms/ASelect.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const options = [
  { value: 'a', label: 'Альфа' },
  { value: 'b', label: 'Бета', disabled: true },
  { separator: true },
  { value: 'c', label: 'Гамма' },
];

const settle = async () => {
  await nextTick();
  await nextTick();
};

const optionElements = () => [...document.querySelectorAll('[role="option"]')];

const mountSelect = (props = {}) =>
  mount(ASelect, {
    props: { options, modelValue: 'a', ...props },
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
    attachTo: document.body,
  });

afterEach(() => {
  document.body.innerHTML = '';
});

describe('ASelect', () => {
  it('показывает опции, пропуская разделитель, и отдаёт выбранную', async () => {
    const wrapper = mountSelect();
    const trigger = wrapper.find('[role="combobox"]');

    await trigger.trigger('keydown', { key: 'Enter' });
    await settle();

    const optionsInList = optionElements();
    expect(optionsInList.map(option => option.textContent.trim())).toEqual([
      'Альфа',
      'Бета',
      'Гамма',
    ]);

    optionsInList[2].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    await settle();

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['c']);
    wrapper.unmount();
  });

  it('недоступную опцию выбрать нельзя', async () => {
    const wrapper = mountSelect({ modelValue: undefined });

    await wrapper.find('[role="combobox"]').trigger('keydown', { key: 'Enter' });
    await settle();

    const disabled = optionElements().find(option => option.textContent.includes('Бета'));
    expect(disabled.getAttribute('aria-disabled')).toBe('true');

    disabled.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();

    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    wrapper.unmount();
  });

  it('disabled не даёт открыть список, close закрывает', async () => {
    const disabled = mountSelect({ disabled: true });
    disabled.vm.open();
    await settle();
    expect(optionElements()).toHaveLength(0);
    disabled.unmount();

    const wrapper = mountSelect();
    wrapper.vm.open();
    await settle();
    expect(optionElements().length).toBeGreaterThan(0);

    wrapper.vm.close();
    await settle();
    expect(optionElements()).toHaveLength(0);
    wrapper.unmount();
  });

  it('ariaLabel становится именем триггера', () => {
    const wrapper = mountSelect({ ariaLabel: 'Выбор значения' });

    expect(wrapper.find('[role="combobox"]').attributes('aria-label')).toBe(
      'Выбор значения',
    );
    wrapper.unmount();
  });
});
