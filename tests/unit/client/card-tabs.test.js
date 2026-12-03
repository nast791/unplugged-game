// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, watch } from 'vue';

/**
 * Молекула табов: только переключение типов. Содержимое таба приходит слотом с именем типа —
 * стопки дублей рисует отдельная `CardStacks`.
 */
globalThis.ref = ref;
globalThis.watch = watch;

vi.mock('~/components/atoms/ATabs.vue', () => ({
  default: defineComponent({
    name: 'ATabs',
    props: { items: { type: Array, default: () => [] }, modelValue: { type: String, default: '' } },
    setup(props, { slots }) {
      return () =>
        h(
          'div',
          props.items.map(item =>
            h('section', { 'data-tab': item.id, 'data-label': item.label }, slots[item.id]?.()),
          ),
        );
    },
  }),
}));

const { default: CardTabs } = await import('~/components/molecules/game/cards/CardTabs.vue');

const items = [
  { id: 'attack', label: 'Атака · 2' },
  { id: 'defense', label: 'Защита · 1' },
];

describe('молекула CardTabs', () => {
  it('отдаёт табы с подписями и содержимое своего типа', () => {
    const wrapper = mount(CardTabs, {
      props: { items },
      slots: { attack: () => h('i', { 'data-content': 'attack' }) },
    });

    expect(wrapper.findAll('[data-tab]').map(tab => tab.attributes('data-label'))).toEqual([
      'Атака · 2',
      'Защита · 1',
    ]);
    expect(wrapper.find('[data-content="attack"]').exists()).toBe(true);
  });
});
