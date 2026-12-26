// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: ASwitch } = await import('~/components/atoms/ASwitch.vue');

describe('ASwitch', () => {
  it('состояние приходит из модели, клик переключает его', async () => {
    const wrapper = mount(ASwitch, {
      props: { label: 'Звук', modelValue: false },
    });
    const control = wrapper.find('[role="switch"]');

    expect(wrapper.text()).toContain('Звук');
    expect(control.attributes('aria-checked')).toBe('false');

    await control.trigger('click');

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([true]);
  });

  it('включённая модель отражена в aria-checked', () => {
    const wrapper = mount(ASwitch, { props: { modelValue: true } });

    expect(wrapper.find('[role="switch"]').attributes('aria-checked')).toBe('true');
  });

  it('disabled отключает переключатель', () => {
    const wrapper = mount(ASwitch, { props: { disabled: true } });

    expect(wrapper.find('[role="switch"]').attributes('disabled')).toBeDefined();
  });
});
