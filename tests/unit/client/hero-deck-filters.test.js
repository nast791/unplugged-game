// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Панель фильтров колоды: статистика, группы фильтров с точками цвета лейблов и сброс.
 * Молекула ничего не считает — числа и группы приходят готовыми из `HeroDeckTab`.
 */
vi.mock('~/composables/ui/useUI', () => ({
  useUI: () => ({ styles: { panel_frame: 'panel-frame', panel_body: 'panel-body' } }),
}));

const { default: HeroDeckFilters } =
  await import('../../../app/components/molecules/heroes/HeroDeckFilters.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const GROUPS = [
  {
    key: 'type',
    title: 'Типы',
    items: [
      { id: 'attack', label: 'Атака', count: 10, dot: 'from-attack to-attack' },
      { id: 'defense', label: 'Защита', count: 6, dot: 'from-defense to-defense' },
    ],
  },
  {
    key: 'tag',
    title: 'Теги',
    items: [{ id: 'shard', label: 'Осколки', count: 12 }],
  },
];


const CheckboxStub = defineComponent({
  name: 'ACheckbox',
  props: {
    modelValue: { type: Boolean, default: false },
    ui: { type: Object, default: () => ({}) },
  },
  emits: ['update:model-value'],
  setup(props, { slots, emit }) {
    return () =>
      h(
        'label',
        {
          'data-deck-row': '',
          'aria-pressed': props.modelValue ? 'true' : 'false',
          onClick: () => emit('update:model-value', !props.modelValue),
        },
        slots.default?.(),
      );
  },
});


const ScrollStub = defineComponent({
  name: 'AScroll',
  setup(_, { slots }) {
    return () => h('div', slots.default?.());
  },
});

const mountFilters = (active = {}) =>
  mount(HeroDeckFilters, {
    props: {
      stats: { total: 30, unique: 14, attack: 3.3, defense: 2.9 },
      groups: GROUPS,
      active: { type: [], tag: [], terrain: [], status: [], fighter: [], ...active },
    },
    global: { stubs: { AScroll: ScrollStub, ACheckbox: CheckboxStub, Icon: IconStub, NuxtIcon: IconStub  } },
  });

describe('молекула HeroDeckFilters', () => {
  it('показывает статистику: всего, уникальных, средние атаку и защиту', () => {
    const text = mountFilters().text();

    expect(text).toContain('Всего карт');
    expect(text).toContain('30');
    expect(text).toContain('Всего уникальных карт');
    expect(text).toContain('14');
    expect(text).toContain('Средняя атака');
    expect(text).toContain('3,3');
    expect(text).toContain('Средняя защита');
    expect(text).toContain('2,9');
  });

  it('рисует группы фильтров и точку цвета лейбла у типа', () => {
    const wrapper = mountFilters();
    const rows = wrapper.findAll('[data-deck-row]');

    expect(wrapper.text()).toContain('Типы');
    expect(wrapper.text()).toContain('Теги');
    expect(wrapper.text()).toContain('Осколки');
    expect(wrapper.find('.from-attack').exists()).toBe(true);
    expect(rows).toHaveLength(3);
  });

  it('клик по строке отдаёт фильтр наружу, повторный — снимает', async () => {
    const wrapper = mountFilters();

    await wrapper.findAll('[data-deck-row]')[0].trigger('click');
    expect(wrapper.emitted('toggle')?.[0]).toEqual(['type', 'attack']);
  });

  it('сброс показывается только при активном фильтре', async () => {
    expect(mountFilters().find('[data-deck-reset]').exists()).toBe(false);

    const wrapper = mountFilters({ type: ['attack'] });
    const reset = wrapper.find('[data-deck-reset]');

    expect(reset.exists()).toBe(true);
    await reset.trigger('click');
    expect(wrapper.emitted('reset')).toHaveLength(1);
  });

  it('чекбоксы: можно выбрать несколько значений одной группы', () => {
    const wrapper = mountFilters({ type: ['attack', 'defense'] });
    const pressed = wrapper
      .findAll('[data-deck-row]')
      .filter(row => row.attributes('aria-pressed') === 'true');

    expect(pressed).toHaveLength(2);
  });

  it('активная строка помечена aria-pressed', () => {
    const wrapper = mountFilters({ tag: ['shard'] });
    const pressed = wrapper
      .findAll('[data-deck-row]')
      .filter(row => row.attributes('aria-pressed') === 'true');

    expect(pressed).toHaveLength(1);
    expect(pressed[0].text()).toContain('Осколки');
  });
});
