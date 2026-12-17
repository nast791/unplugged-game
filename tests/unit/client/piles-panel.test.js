// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h } from 'vue';
import { rules } from '../../../shared/constants/rules.js';

/**
 * Панель карт героя над гексом: рука (сколько в руке / лимит), колода и сброс. Сниженный эффектом
 * лимит руки и пустая колода подсвечиваются красным; клик по зоне открывает её окно.
 */
globalThis.computed = computed;

vi.mock('~/components/atoms/ATooltip.vue', () => ({
  default: defineComponent({
    name: 'ATooltip',
    props: { text: { type: String, default: '' } },
    setup:
      (props, { slots }) =>
      () =>
        h('div', { 'data-tooltip': props.text }, slots.default?.()),
  }),
}));

const { default: PilesPanel } = await import('~/components/molecules/game/heroes/PilesPanel.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const base = {
  id: 'anubis',
  hand: [{ instanceId: 'a1' }, { instanceId: 'a2' }],
  handCount: 5,
  deckCount: 25,
  deckVisible: true,
  discardCount: 3,
  limitHand: rules.maxHandSize,
};

const mountPanel = (player = {}) =>
  mount(PilesPanel, {
    props: { player: { ...base, ...player } },
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
  });

const zone = (wrapper, name) => wrapper.find(`[data-piles-zone="${name}"]`);

describe('молекула PilesPanel', () => {
  it('показывает руку с лимитом, колоду и сброс', () => {
    const wrapper = mountPanel();

    expect(zone(wrapper, 'hand').text()).toBe(`5/${rules.maxHandSize}`);
    expect(zone(wrapper, 'deck').text()).toBe('25');
    expect(zone(wrapper, 'discard').text()).toBe('3');
  });

  it('открывает окно своей зоны кликом', async () => {
    const wrapper = mountPanel();

    await zone(wrapper, 'hand').trigger('click');
    await zone(wrapper, 'deck').trigger('click');
    await zone(wrapper, 'discard').trigger('click');

    expect(wrapper.emitted('open')).toEqual([['hand'], ['deck'], ['discard']]);
  });

  it('гасит зону, которую нечем открыть', () => {
    const empty = mountPanel({
      hand: [],
      handCount: 0,
      deckVisible: false,
      deckCount: 0,
      discardCount: 0,
    });

    expect(zone(empty, 'hand').attributes('disabled')).toBeDefined();
    expect(zone(empty, 'deck').attributes('disabled')).toBeDefined();
    expect(zone(empty, 'discard').attributes('disabled')).toBeDefined();
    expect(zone(mountPanel(), 'hand').attributes('disabled')).toBeUndefined();
  });

  it('окно сброса открывается и при одних уничтоженных картах', async () => {
    const wrapper = mountPanel({ discardCount: 0, destroyedCount: 1 });
    const button = zone(wrapper, 'discard');

    expect(button.attributes('disabled')).toBeUndefined();
    await button.trigger('click');

    expect(wrapper.emitted('open')).toEqual([['discard']]);
  });
});
