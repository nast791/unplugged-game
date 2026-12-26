// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { h, nextTick } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: ATooltip } = await import('~/components/atoms/ATooltip.vue');

const settle = async () => {
  await nextTick();
  await nextTick();
};

const mountTooltip = props =>
  mount(ATooltip, {
    props,
    slots: {
      default: () => h('button', { type: 'button', 'data-trigger': '' }, 'Кнопка'),
    },
    attachTo: document.body,
  });

const trigger = wrapper => wrapper.find('[data-trigger]');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('ATooltip', () => {
  it('открывает подсказку по фокусу на триггере', async () => {
    const wrapper = mountTooltip({ text: 'Пояснение' });

    await trigger(wrapper).trigger('focus');
    await settle();

    expect(document.body.textContent).toContain('Пояснение');
    wrapper.unmount();
  });

  it('disabled не открывает подсказку', async () => {
    const wrapper = mountTooltip({ text: 'Скрытое пояснение', disabled: true });

    await trigger(wrapper).trigger('focus');
    await settle();

    expect(document.body.textContent).not.toContain('Скрытое пояснение');
    wrapper.unmount();
  });

  it('слот content заменяет текст подсказки', async () => {
    const wrapper = mount(ATooltip, {
      slots: {
        default: () => h('button', { type: 'button', 'data-trigger': '' }, 'Кнопка'),
        content: () => h('b', { 'data-tooltip-slot': '' }, 'Свой текст'),
      },
      attachTo: document.body,
    });

    await trigger(wrapper).trigger('focus');
    await settle();

    expect(document.querySelector('[data-tooltip-slot]')?.textContent).toBe('Свой текст');
    wrapper.unmount();
  });
});
