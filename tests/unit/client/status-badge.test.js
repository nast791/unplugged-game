// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Молекула плашки статуса: рисует только картинку статуса и отдаёт наведение. Запасного векторного
 * вида у неё нет — если картинки нет, плашки нет (решение владельца), поэтому проверяются обе ветки.
 * Наведение проверяется отдельно не зря: потеря события — уже случавшийся баг, из-за которого
 * подсказка статуса не появлялась.
 */
const passthrough = name =>
  defineComponent({
    name,
    props: ['config'],
    setup(_props, { slots }) {
      return () => h('div', slots.default?.());
    },
  });

const SHAPES = {
  'v-group': passthrough('VGroup'),
  'v-image': passthrough('VImage'),
  'v-circle': passthrough('VCircle'),
  'v-rect': passthrough('VRect'),
};

const { default: StatusBadge } = await import('~/components/molecules/game/board/StatusBadge.vue');

const badge = {
  id: 'blinded',
  title: 'Ослепление',
  text: 'Дальность атаки снижена до 1.',
  anchor: { x: 0, y: 0, size: 20, outer: 11 },
  image: { x: 0, y: 0, width: 22, height: 22, listening: true },
};

const mountBadge = props =>
  mount(StatusBadge, {
    props: { badge: { ...badge, ...props } },
    global: { components: SHAPES },
  });

describe('молекула StatusBadge', () => {
  it('рисует картинку статуса и ничего лишнего', () => {
    const wrapper = mountBadge();

    expect(wrapper.findAllComponents({ name: 'VImage' })).toHaveLength(1);
    // нарисованных слоёв больше нет
    expect(wrapper.findAllComponents({ name: 'VCircle' })).toHaveLength(0);
    expect(wrapper.findAllComponents({ name: 'VRect' })).toHaveLength(0);
  });

  it('отдаёт наведение наружу: без этого подсказка статуса не появляется', () => {
    const wrapper = mountBadge();
    const group = wrapper.findComponent({ name: 'VGroup' });

    group.props('config').onMouseenter();
    group.props('config').onMouseleave();

    expect(wrapper.emitted('hover')?.[0]?.[0].id).toBe('blinded');
    expect(wrapper.emitted('leave')).toBeTruthy();
  });

  it('без картинки не рисует ничего: запасного вида у плашки нет', () => {
    const wrapper = mountBadge({ image: null });

    expect(wrapper.findAllComponents({ name: 'VImage' })).toHaveLength(0);
    expect(wrapper.findAllComponents({ name: 'VCircle' })).toHaveLength(0);
  });
});
