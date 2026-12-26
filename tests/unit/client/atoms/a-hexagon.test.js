// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: AHexagon } = await import('~/components/atoms/AHexagon.vue');

describe('AHexagon', () => {
  it('рисует содержимое во внутреннем слое', () => {
    const wrapper = mount(AHexagon, {
      slots: { default: () => h('b', 'Содержимое') },
    });

    expect(wrapper.text()).toContain('Содержимое');
  });
});
