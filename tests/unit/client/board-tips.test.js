// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h, ref } from 'vue';

/**
 * Молекула подсказки доски: берёт готовый набор из карты доски (`tipOf`) — `Label` с остриём, плашку и
 * текст. Какую из трёх подсказок показать, решает карта, поэтому пустой набор не рисует ничего.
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
  'v-label': passthrough('VLabel'),
  'v-tag': passthrough('VTag'),
  'v-text': passthrough('VText'),
};

const { BOARD_MAP_KEY } = await import('~/composables/ui/useBoardMapContext.js');
const { default: BoardTips } = await import('~/components/molecules/game/board/BoardTips.vue');

const tip = {
  anchor: { x: 100, y: 40, listening: false },
  tag: { fill: '#15151a', pointerDirection: 'down' },
  text: { text: 'Анубис\nЗдоровье 6/6 · Удар 1 · Шаг 3' },
};

const mountTips = value =>
  mount(BoardTips, {
    global: {
      components: SHAPES,
      provide: { [BOARD_MAP_KEY]: { tipOf: ref(value) } },
    },
  });

describe('молекула BoardTips', () => {
  it('рисует подсказку: Label, плашку и текст', () => {
    const wrapper = mountTips(tip);
    const label = wrapper.findComponent({ name: 'VLabel' });

    expect(label.props('config')).toEqual(tip.anchor);
    expect(wrapper.findComponent({ name: 'VTag' }).props('config')).toEqual(tip.tag);
    expect(wrapper.findComponent({ name: 'VText' }).props('config')).toEqual(tip.text);
  });

  it('без наведения не рисует ничего', () => {
    const wrapper = mountTips(null);

    expect(wrapper.findComponent({ name: 'VLabel' }).exists()).toBe(false);
    expect(wrapper.findComponent({ name: 'VText' }).exists()).toBe(false);
  });
});
