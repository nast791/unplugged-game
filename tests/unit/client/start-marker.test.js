// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Молекула стартового маркера: берёт маркер узла из карты доски и рисует кружок с номером места.
 * Курсор она не перехватывает — это метка поверх подсветки, а не интерактивная фигура.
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
  'v-text': passthrough('VText'),
};

const { BOARD_MAP_KEY } = await import('~/composables/ui/useBoardMapContext.js');
const { default: StartMarker } = await import('~/components/molecules/game/board/StartMarker.vue');

const marker = {
  id: '7',
  placement: 'right',
  size: 12,
  disc: { x: 100, y: 80, radius: 12, fill: '#000000' },
  label: { x: 88, y: 74, width: 24, text: '1' },
};

const mountMarker = value =>
  mount(StartMarker, {
    props: { node: { id: '7' } },
    global: {
      components: SHAPES,
      provide: { [BOARD_MAP_KEY]: { startMarkerOf: () => value } },
    },
  });

describe('молекула StartMarker', () => {
  it('рисует кружок и номер места в группе без перехвата курсора', () => {
    const wrapper = mountMarker(marker);
    const group = wrapper.findComponent({ name: 'VGroup' });

    expect(group.props('config')).toEqual({ listening: false, name: 'start-marker' });
    expect(wrapper.findComponent({ name: 'VCircle' }).props('config')).toMatchObject({
      radius: 12,
    });
    expect(wrapper.findComponent({ name: 'VText' }).props('config')).toMatchObject({ text: '1' });
  });

  it('не добавляет лишних фигур: только кружок и цифра', () => {
    const wrapper = mountMarker(marker);

    expect(wrapper.findAllComponents({ name: 'VCircle' })).toHaveLength(1);
    expect(wrapper.findAllComponents({ name: 'VText' })).toHaveLength(1);
  });

  it('без маркера ничего не рисует', () => {
    const wrapper = mountMarker(null);

    expect(wrapper.findComponent({ name: 'VGroup' }).exists()).toBe(false);
  });
});
