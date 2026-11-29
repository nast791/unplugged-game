// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { useDragScroll } from '../../../app/composables/ui/useDragScroll.js';

const Host = defineComponent({
  setup() {
    const viewport = ref(null);
    const clicks = ref(0);
    const drag = useDragScroll(viewport, { threshold: 4 });
    return { viewport, clicks, drag };
  },
  render() {
    return h('div', { ref: 'viewport' }, [
      h(
        'div',
        {
          'data-drag-area': '',
          'onPointerdown': this.drag.handlers.onPointerdown,
          'onClickCapture': this.drag.handlers.onClickCapture,
        },
        [h('button', { 'data-hero': '', 'onClick': () => this.clicks++ }, 'hero')],
      ),
    ]);
  },
});

const pointer = (type, options = {}) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    clientY: 0,
    ...options,
  });

const mounted = [];
const mountHost = () => {
  const wrapper = mount(Host, { attachTo: document.body });
  mounted.push(wrapper);
  return wrapper;
};

const dragBy = (wrapper, deltaY) => {
  const area = wrapper.find('[data-drag-area]').element;
  area.dispatchEvent(pointer('pointerdown', { clientY: 100 }));
  area.dispatchEvent(pointer('pointermove', { clientY: 100 + deltaY }));
  area.dispatchEvent(pointer('pointerup', { clientY: 100 + deltaY }));
  return area;
};

afterEach(() => {
  while (mounted.length) mounted.pop().unmount();
});

describe('useDragScroll', () => {
  it('перетаскивание вверх прокручивает сетку вниз', async () => {
    const wrapper = mountHost();

    dragBy(wrapper, -40);
    await nextTick();

    expect(wrapper.vm.viewport.scrollTop).toBe(40);
  });

  it('клик после перетаскивания не выбирает героя', async () => {
    const wrapper = mountHost();
    const button = wrapper.find('button').element;

    button.dispatchEvent(pointer('pointerdown', { clientY: 100 }));
    button.dispatchEvent(pointer('pointermove', { clientY: 60 }));
    button.dispatchEvent(pointer('pointerup', { clientY: 60 }));
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await nextTick();

    expect(wrapper.vm.clicks).toBe(0);
  });

  it('клик без движения выбирает героя', async () => {
    const wrapper = mountHost();
    const button = wrapper.find('button').element;

    button.dispatchEvent(pointer('pointerdown', { clientY: 100 }));
    button.dispatchEvent(pointer('pointerup', { clientY: 100 }));
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(wrapper.vm.clicks).toBe(1);
  });

  it('жест пальцем остаётся нативному скроллу', async () => {
    const wrapper = mountHost();
    const area = wrapper.find('[data-drag-area]').element;

    area.dispatchEvent(pointer('pointerdown', { pointerType: 'touch', clientY: 100 }));
    area.dispatchEvent(pointer('pointermove', { pointerType: 'touch', clientY: 40 }));
    area.dispatchEvent(pointer('pointerup', { pointerType: 'touch', clientY: 40 }));

    expect(wrapper.vm.viewport.scrollTop).toBe(0);
  });
});
