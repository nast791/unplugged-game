// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: AButton } = await import('~/components/atoms/AButton.vue');

describe('AButton', () => {
  it('по умолчанию — обычная кнопка, клик уходит наружу', async () => {
    const onClick = vi.fn();
    const wrapper = mount(AButton, {
      attrs: { onClick },
      slots: { default: () => 'Текст' },
    });
    const button = wrapper.find('button');

    expect(button.attributes('type')).toBe('button');
    await button.trigger('click');

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('type задаётся пропом, атрибуты не теряются', () => {
    const wrapper = mount(AButton, {
      props: { type: 'submit' },
      attrs: { 'data-testid': 'submit' },
    });
    const button = wrapper.find('button');

    expect(button.attributes('type')).toBe('submit');
    expect(button.attributes('data-testid')).toBe('submit');
  });

  it('loading отключает кнопку и заменяет ведущий слот спиннером', () => {
    const wrapper = mount(AButton, {
      props: { loading: true },
      slots: {
        leading: () => h('i', { 'data-leading': '' }),
        default: () => 'Текст',
      },
    });

    expect(wrapper.find('button').attributes('disabled')).toBeDefined();
    expect(wrapper.find('[data-leading]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Текст');
  });

  it('без loading ведущий слот на месте', () => {
    const wrapper = mount(AButton, {
      slots: { leading: () => h('i', { 'data-leading': '' }) },
    });

    expect(wrapper.find('[data-leading]').exists()).toBe(true);
  });
});
