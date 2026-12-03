// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Молекула стопок дублей: слой на каждую копию, карта рисуется выключенной, как в окнах стопок.
 */
vi.mock('~/components/molecules/game/cards/Card.vue', () => ({
  default: defineComponent({
    name: 'Card',
    props: { card: { type: Object, required: true }, disabled: { type: Boolean, default: false } },
    setup: props => () => h('i', { 'data-card': String(props.card.instanceId) }),
  }),
}));

const { default: CardStacks } = await import('~/components/molecules/game/cards/CardStacks.vue');

const stacks = [
  { id: 'attack_1', cards: [{ instanceId: 'a1' }, { instanceId: 'a2' }] },
  { id: 'attack_2', cards: [{ instanceId: 'a3' }] },
];

const mountStacks = () => mount(CardStacks, { props: { stacks } });

describe('молекула CardStacks', () => {
  it('раскладывает дубли стопкой: слой на каждую копию', () => {
    const wrapper = mountStacks();
    const stack = wrapper.find('[data-card-stack="2"]');

    expect(stack.exists()).toBe(true);
    expect(
      stack
        .findAll('[data-card-stack-layer]')
        .map(layer => layer.attributes('data-card-stack-layer')),
    ).toEqual(['0', '1']);
    expect(stack.findAll('[data-card]').map(card => card.attributes('data-card'))).toEqual([
      'a1',
      'a2',
    ]);
  });

  it('одиночная карта лежит без лишних слоёв', () => {
    const wrapper = mountStacks();

    expect(wrapper.findAll('[data-card-stack="1"]')).toHaveLength(1);
    expect(wrapper.findAll('[data-card-stack="1"] [data-card-stack-layer]')).toHaveLength(1);
  });
});
