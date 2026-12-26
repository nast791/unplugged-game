// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: AScroll } = await import('~/components/atoms/AScroll.vue');

const viewportOf = wrapper => wrapper.find('[data-reka-scroll-area-viewport]');

const setScroll = (viewport, { top, clientHeight, scrollHeight }) => {
  Object.defineProperties(viewport, {
    scrollTop: { value: top, writable: true, configurable: true },
    clientHeight: { value: clientHeight, configurable: true },
    scrollHeight: { value: scrollHeight, configurable: true },
  });
};

describe('AScroll', () => {
  it('событие прокрутки отдаёт позицию и границы', async () => {
    const wrapper = mount(AScroll, {
      slots: { default: () => h('div', { 'data-content': '' }, 'Содержимое') },
    });
    const viewport = viewportOf(wrapper);
    setScroll(viewport.element, { top: 20, clientHeight: 100, scrollHeight: 200 });

    await viewport.trigger('scroll');

    expect(wrapper.emitted('scroll')?.at(-1)?.[0]).toEqual({
      top: 20,
      atTop: false,
      atBottom: false,
      scrollable: true,
    });
  });

  it('remeasure пересчитывает границы после изменения контента', async () => {
    const wrapper = mount(AScroll, { slots: { default: () => h('div', 'Содержимое') } });
    const viewport = viewportOf(wrapper).element;
    setScroll(viewport, { top: 0, clientHeight: 100, scrollHeight: 200 });

    wrapper.vm.remeasure();
    expect(wrapper.emitted('scroll')?.at(-1)?.[0]).toEqual({
      top: 0,
      atTop: true,
      atBottom: false,
      scrollable: true,
    });

    Object.defineProperty(viewport, 'scrollTop', {
      value: 100,
      writable: true,
      configurable: true,
    });
    wrapper.vm.remeasure();
    expect(wrapper.emitted('scroll')?.at(-1)?.[0]).toEqual({
      top: 100,
      atTop: false,
      atBottom: true,
      scrollable: true,
    });
  });
});
