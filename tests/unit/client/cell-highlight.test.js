// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Молекула подсветки клетки: свечение и кольцо активной клетки либо пульсирующая волна. Конфиги берёт
 * из карты доски по узлу, группа стоит в центре клетки и курсор не перехватывает.
 */
const passthrough = name =>
  defineComponent({
    name,
    props: { config: { type: Object, default: null } },
    setup(_props, { slots }) {
      return () => h('div', slots.default?.());
    },
  });

const SHAPES = {
  'v-group': passthrough('VGroup'),
  'v-circle': passthrough('VCircle'),
};

const { BOARD_MAP_KEY } = await import('~/composables/ui/useBoardMapContext.js');
const { default: CellHighlight } =
  await import('~/components/molecules/game/board/CellHighlight.vue');

const node = { id: 1, x: 100, y: 80 };

const mountHighlight = shape =>
  mount(CellHighlight, {
    props: { node },
    global: {
      components: SHAPES,
      provide: { [BOARD_MAP_KEY]: { highlightOf: () => shape } },
    },
  });

describe('молекула CellHighlight', () => {
  it('ставит свечение и кольцо в центр клетки и не перехватывает курсор', () => {
    const wrapper = mountHighlight({
      // гало — два слоя (плотный у клетки и широкий снаружи), каждый своим кружком
      glow: [
        { radius: 41, strokeWidth: 10, opacity: 0.28 },
        { radius: 47, strokeWidth: 16, opacity: 0.12 },
      ],
      ring: { radius: 38, stroke: '#22d3ee', shadowBlur: 0 },
      pulse: null,
    });
    const group = wrapper.findComponent({ name: 'VGroup' });

    expect(group.props('config')).toMatchObject({ x: 100, y: 80, listening: false });
    expect(wrapper.findAllComponents({ name: 'VCircle' })).toHaveLength(3);
    // наружный слой шире и прозрачнее внутреннего
    const glows = wrapper
      .findAllComponents({ name: 'VCircle' })
      .slice(0, 2)
      .map(circle => circle.props('config'));
    expect(glows[1].radius).toBeGreaterThan(glows[0].radius);
    expect(glows[1].opacity).toBeLessThan(glows[0].opacity);
  });

  it('рисует волну отдельным кружком, когда пришёл пульс', () => {
    const wrapper = mountHighlight({
      glow: null,
      ring: null,
      pulse: { radius: 40, pulseRing: true, baseRadius: 36 },
    });
    const circles = wrapper.findAllComponents({ name: 'VCircle' });

    expect(circles).toHaveLength(1);
    expect(circles[0].props('config')).toMatchObject({ pulseRing: true });
  });

  it('без подсветки не рисует группу', () => {
    const wrapper = mountHighlight(null);

    expect(wrapper.findComponent({ name: 'VGroup' }).exists()).toBe(false);
  });
});
