// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: AAchievementBadge } =
  await import('~/components/atoms/AAchievementBadge.vue');

describe('AAchievementBadge', () => {
  it('рисует переданный слот и пропускает атрибуты на корень', () => {
    const wrapper = mount(AAchievementBadge, {
      attrs: { 'data-badge': 'title' },
      slots: { default: () => h('b', 'Награда') },
    });

    expect(wrapper.find('[data-badge="title"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Награда');
  });
});
