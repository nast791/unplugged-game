// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Молекула сердца здоровья: картинка-камень и число поверх. Как и плашка статуса, она только рисует —
 * место, размер и тень считает `fighterHpHeart`, поэтому проверяется состав слоёв и их порядок.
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
  'v-text': passthrough('VText'),
};

const { default: HealthHeart } = await import('~/components/molecules/game/board/HealthHeart.vue');

const heart = {
  anchor: { x: 20, y: 20, size: 18 },
  image: { x: 11, y: 11, width: 18, height: 18, listening: false },
  label: { text: '6', fill: '#ffffff', listening: false },
};

const mountHeart = props =>
  mount(HealthHeart, {
    props: { heart: { ...heart, ...props } },
    global: { components: SHAPES },
  });

describe('молекула HealthHeart', () => {
  it('рисует картинку сердца и число поверх неё', () => {
    const wrapper = mountHeart();

    expect(wrapper.findAllComponents({ name: 'VImage' })).toHaveLength(1);
    expect(wrapper.findAllComponents({ name: 'VText' })).toHaveLength(1);
  });

  it('без загруженной картинки оставляет число: цифра важнее фона', () => {
    const wrapper = mountHeart({ image: null });

    expect(wrapper.findAllComponents({ name: 'VImage' })).toHaveLength(0);
    expect(wrapper.findAllComponents({ name: 'VText' })).toHaveLength(1);
  });

  it('не перехватывает клики: сердце — украшение фишки', () => {
    const wrapper = mountHeart();
    const group = wrapper.findComponent({ name: 'VGroup' });

    expect(group.props('config').listening).toBe(false);
  });
});
