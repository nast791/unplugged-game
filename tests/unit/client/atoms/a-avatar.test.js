// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: AAvatar } = await import('~/components/atoms/AAvatar.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const mountAvatar = props =>
  mount(AAvatar, {
    props,
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
  });

describe('AAvatar', () => {
  it('без картинки показывает инициалы из alt', () => {
    const wrapper = mountAvatar({ alt: 'Аня Иванова' });

    expect(wrapper.text()).toContain('АИ');
  });

  it('иконка заменяет инициалы', () => {
    const wrapper = mountAvatar({ alt: 'Аня Иванова', icon: 'lucide:user' });

    expect(wrapper.find('[data-icon="lucide:user"]').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('АИ');
  });

  it('src ставит картинку, alt остаётся у изображения', () => {
    const wrapper = mountAvatar({ src: '/avatar.webp', alt: 'Аня Иванова' });

    expect(wrapper.find('img').attributes('src')).toBe('/avatar.webp');
    expect(wrapper.find('img').attributes('alt')).toBe('Аня Иванова');
  });
});
