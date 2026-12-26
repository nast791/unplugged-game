// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: ARadio } = await import('~/components/atoms/ARadio.vue');
const { default: ARadioGroup } = await import('~/components/atoms/ARadioGroup.vue');

describe('ARadio', () => {
  it('показывает подпись, выбранность и недоступность из группы', () => {
    const wrapper = mount(ARadioGroup, {
      props: { modelValue: 'a' },
      slots: {
        default: () => [
          h(ARadio, { value: 'a', label: 'Первый' }),
          h(ARadio, { value: 'b', disabled: true }, { default: () => 'Второй' }),
        ],
      },
    });
    const radios = wrapper.findAll('[role="radio"]');

    expect(radios[0].attributes('aria-checked')).toBe('true');
    expect(radios[1].attributes('aria-checked')).toBe('false');
    expect(radios[1].attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('Первый');
    expect(wrapper.text()).toContain('Второй');
  });
});
