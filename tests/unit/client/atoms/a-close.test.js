// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: AClose } = await import('~/components/atoms/AClose.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

describe('AClose', () => {
  it('отдаёт клик и подпись кнопке', async () => {
    const wrapper = mount(AClose, {
      props: { label: 'Закрыть окно' },
      global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
    });
    const button = wrapper.find('button');

    expect(button.attributes('type')).toBe('button');
    expect(button.attributes('aria-label')).toBe('Закрыть окно');

    await button.trigger('click');
    expect(wrapper.emitted('click')).toHaveLength(1);
  });

  it('иконка задаётся пропом', () => {
    const wrapper = mount(AClose, {
      props: { icon: 'lucide:arrow-left' },
      global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
    });

    expect(wrapper.find('[data-icon="lucide:arrow-left"]').exists()).toBe(true);
  });
});
