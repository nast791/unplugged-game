// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Молекула клетки поля: берёт карту доски из контекста и раскладывает слои, которые собрал `cellConfigsOf`.
 * Проверяем порядок и то, что необязательные слои (текстура-картинка, разделители, номер) появляются
 * только когда есть данные.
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
  'v-circle': passthrough('VCircle'),
  'v-wedge': passthrough('VWedge'),
  'v-arc': passthrough('VArc'),
  'v-line': passthrough('VLine'),
  'v-image': passthrough('VImage'),
  'v-text': passthrough('VText'),
};

const { BOARD_MAP_KEY } = await import('~/composables/ui/useBoardMapContext.js');
const { default: BoardCell } = await import('~/components/molecules/game/board/BoardCell.vue');

const flat = {
  id: 7,
  x: 120,
  y: 80,
  hit: { radius: 50 },
  circle: { radius: 44 },
  sectors: [],
  patterns: [{ clipFunc: () => {}, tile: { image: 'scene', width: 88 } }],
  dividers: [],
  outline: null,
  marks: [],
};

const mountCell = props =>
  mount(BoardCell, {
    props: { node: { id: flat.id } },
    global: {
      components: SHAPES,
      provide: { [BOARD_MAP_KEY]: { cellConfigsOf: () => ({ ...flat, ...props }) } },
    },
  });

describe('молекула BoardCell', () => {
  it('рисует клетку и держит её координаты в группе', () => {
    const wrapper = mountCell();
    const group = wrapper.findComponent({ name: 'VGroup' });

    expect(group.props('config')).toMatchObject({ x: 120, y: 80, cellName: 'cell', cellId: 7 });
    // попадание под клик + база клетки
    expect(wrapper.findAllComponents({ name: 'VCircle' })).toHaveLength(2);
    // блика-дуги по верхней кромке больше нет (решение владельца)
    expect(wrapper.findAllComponents({ name: 'VArc' })).toHaveLength(0);
    // текстура земли — картинкой по клетке, заливки-узора больше нет
    expect(wrapper.findAllComponents({ name: 'VImage' })).toHaveLength(1);
    expect(wrapper.findAllComponents({ name: 'VRect' })).toHaveLength(0);
    // номера клеток по умолчанию нет
    expect(wrapper.findAllComponents({ name: 'VText' })).toHaveLength(0);
  });

  it('цельная сцена статуса рисуется картинкой, а сектор — клином', () => {
    const wrapper = mountCell({
      patterns: [{ clipFunc: () => {}, tile: { image: 'scene', width: 88 } }],
      sectors: [{ angle: 180, rotation: 0 }],
      dividers: [{ points: [0, 0, 40, 0] }],
      outline: { radius: 44 },
    });

    expect(wrapper.findAllComponents({ name: 'VImage' })).toHaveLength(1);
    expect(wrapper.findAllComponents({ name: 'VRect' })).toHaveLength(0);
    expect(wrapper.findAllComponents({ name: 'VWedge' })).toHaveLength(1);
    expect(wrapper.findAllComponents({ name: 'VLine' })).toHaveLength(1);
    // обводка секторов появляется только у многосекторной клетки: попадание + база + обводка
    expect(wrapper.findAllComponents({ name: 'VCircle' })).toHaveLength(3);
  });
});
