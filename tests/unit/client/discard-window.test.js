// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, ref } from 'vue';

globalThis.computed = computed;
globalThis.ref = ref;

vi.mock('~/components/molecules/game/cards/CardsWindow.vue', () => ({
  default: defineComponent({
    name: 'CardsWindow',
    props: { name: String, title: String },
    setup:
      (props, { slots }) =>
      () =>
        h('div', { 'data-window': props.name, 'data-title': props.title }, slots.default?.()),
  }),
}));

vi.mock('~/components/molecules/game/cards/CardTabs.vue', () => ({
  default: defineComponent({
    name: 'CardTabs',
    props: { items: { type: Array, default: () => [] } },
    setup:
      (props, { slots }) =>
      () =>
        h(
          'div',
          props.items.flatMap(item => [
            h('span', { 'data-tab': item.id, 'data-label': item.label }),
            h('section', { 'data-slot': item.id }, slots[item.id]?.()),
          ]),
        ),
  }),
}));

vi.mock('~/components/molecules/game/cards/CardStacks.vue', () => ({
  default: defineComponent({
    name: 'CardStacks',
    props: { stacks: { type: Array, default: () => [] } },
    setup: props => () => {
      const count = props.stacks.reduce((sum, stack) => sum + stack.cards.length, 0);
      return h('div', { 'data-stacks': count }, String(count));
    },
  }),
}));

const players = ref([
  {
    id: '0',
    name: 'Alpha',
    fighters: [{ type: 'hero', name: 'Анубис' }],
    discard: [{ id: 'a', instanceId: 'a_1', type: 'attack', title: 'A' }],
    destroyed: [{ id: 'b', instanceId: 'b_1', type: 'effect', title: 'B' }],
  },
]);

vi.mock('~/composables/game/useGameSession.js', () => ({
  useGameSession: () => ({ players }),
}));

vi.mock('~/composables/ui/useModal.js', async () => {
  const { ref: vueRef } = await import('vue');
  return { useModalPayload: () => vueRef({ playerId: '0' }) };
});

const { default: DiscardWindow } = await import('~/components/molecules/game/cards/DiscardWindow.vue');

describe('молекула DiscardWindow', () => {
  it('добавляет отдельный таб «Уничтожены» и показывает в нём уничтоженные карты', () => {
    const wrapper = mount(DiscardWindow);
    const labels = wrapper.findAll('[data-tab]').map(tab => tab.attributes('data-label'));

    expect(labels).toEqual(['Атака · 1', 'Уничтожены · 1']);
    expect(wrapper.find('[data-slot="destroyed"] [data-stacks]').text()).toBe('1');
    expect(wrapper.find('[data-slot="attack"] [data-stacks]').text()).toBe('1');
  });

  it('без уничтоженных карт таба нет', () => {
    players.value = [{ ...players.value[0], destroyed: [] }];
    const wrapper = mount(DiscardWindow);

    expect(wrapper.findAll('[data-tab]').map(tab => tab.attributes('data-tab'))).toEqual([
      'attack',
    ]);
  });
});
