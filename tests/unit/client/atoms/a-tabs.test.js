// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { h, nextTick } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: ATabs } = await import('~/components/atoms/ATabs.vue');

const items = [
  { id: 'one', label: 'Первый' },
  { id: 'two', label: 'Второй' },
];

const slots = {
  one: () => h('p', { 'data-panel': 'one' }, 'Содержимое первого'),
  two: () => h('p', { 'data-panel': 'two' }, 'Содержимое второго'),
};

describe('ATabs', () => {
  it('рисует вкладки и содержимое выбранной', () => {
    const wrapper = mount(ATabs, {
      props: { items, modelValue: 'one' },
      slots,
    });
    const tabs = wrapper.findAll('[role="tab"]');

    expect(tabs.map(tab => tab.text())).toEqual(['Первый', 'Второй']);
    expect(tabs[0].attributes('aria-selected')).toBe('true');
    expect(tabs[1].attributes('aria-selected')).toBe('false');
    expect(wrapper.find('[data-panel="one"]').exists()).toBe(true);
    expect(wrapper.find('[data-panel="two"]').exists()).toBe(false);
  });

  it('выбор вкладки с клавиатуры сообщает новое значение', async () => {
    const wrapper = mount(ATabs, {
      props: { items, modelValue: 'one' },
      slots,
    });

    await wrapper.findAll('[role="tab"]')[1].trigger('keydown', { key: 'Enter' });
    await nextTick();

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['two']);
  });

  it('vertical задаёт ориентацию вкладок', () => {
    const wrapper = mount(ATabs, {
      props: { items, modelValue: 'one', orientation: 'vertical' },
      slots,
    });

    expect(wrapper.find('[role="tablist"]').attributes('aria-orientation')).toBe('vertical');
  });
});
