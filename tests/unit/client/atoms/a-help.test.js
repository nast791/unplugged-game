// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

vi.mock('~/components/atoms/ATooltip.vue', async () => {
  const { defineComponent: makeComponent, h: makeNode } = await import('vue');
  return {
    default: makeComponent({
      name: 'ATooltip',
      props: {
        text: { type: String, default: '' },
        delayDuration: { type: Number, default: 0 },
        ui: { type: Object, default: () => ({}) },
      },
      setup(props, { slots }) {
        return () =>
          makeNode('span', { 'data-tooltip-text': props.text }, [slots.default?.()]);
      },
    }),
  };
});

const { default: AHelp } = await import('~/components/atoms/AHelp.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const mountHelp = props =>
  mount(AHelp, {
    props,
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
  });

describe('AHelp', () => {
  it('передаёт текст подсказке и кладёт подпись на кнопку', () => {
    const wrapper = mountHelp({
      text: 'Пояснение',
      label: 'Открыть пояснение',
    });

    expect(wrapper.find('button').attributes('aria-label')).toBe('Открыть пояснение');
    expect(wrapper.find('[data-tooltip-text="Пояснение"]').exists()).toBe(true);
  });

  it('рисует иконку-подсказку', () => {
    const wrapper = mountHelp({ text: 'Пояснение' });

    expect(wrapper.find('[data-icon="lucide:circle-help"]').exists()).toBe(true);
  });
});
