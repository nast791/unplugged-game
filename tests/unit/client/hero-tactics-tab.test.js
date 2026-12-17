// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Вкладка «Тактика»: сложность только заполненными звёздами, роль/стиль, карточки стратегий и метки героя.
 * Данные приходят моделью карточки — компонент ничего не считает, кроме звёзд и подписей палитр.
 */
vi.mock('~/composables/ui/useUI', () => ({
  useUI: () => ({ styles: { panel_frame: 'panel-frame', panel_body: 'panel-body' } }),
}));

vi.mock('~/composables/api/terrains.js', () => ({
  useTerrains: () => ({ nameOf: id => ({ ice: 'Лёд' })[id] ?? id, colorOf: () => '#7dd3fc' }),
}));

vi.mock('~/composables/api/statuses.js', () => ({
  useStatuses: () => ({ statusOf: id => ({ frozen: { title: 'Заморозка' } })[id] ?? null }),
}));

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const { default: HeroTacticsTab } =
  await import('../../../app/components/molecules/heroes/HeroTacticsTab.vue');

const HERO = {
  difficulty: 4,
  statuses: ['frozen'],
  terrainAffinity: ['ice'],
  tags: [{ id: 'shard', name: 'Осколки' }],
  tactics: {
    role: 'Медленный контролер-накопитель, играет от защиты.',
    strategies: [
      { id: 'shards', title: 'Копить осколки', text: 'Разыгрывайте и скидывайте карты с меткой.' },
      { id: 'range', title: 'Держать дистанцию', text: 'Кайтите на трёх клетках.' },
    ],
  },
};

const mountTab = () =>
  mount(HeroTacticsTab, {
    props: { hero: HERO },
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
  });

describe('вкладка «Тактика»', () => {
  it('рисует ровно столько звёзд, сколько стоит сложность, без пустых', () => {
    const wrapper = mountTab();
    const stars = wrapper.findAll('[data-icon="mdi:star"]');

    expect(stars).toHaveLength(4);
    expect(wrapper.find('[aria-label="Сложность 4 из 5"]').exists()).toBe(true);
  });

  it('показывает роль и стиль игры', () => {
    expect(mountTab().text()).toContain('Медленный контролер-накопитель, играет от защиты.');
  });

  it('показывает ключевые стратегии', () => {
    const wrapper = mountTab();
    const text = wrapper.text();

    expect(wrapper.find('[data-icon="lucide:compass"]').exists()).toBe(true);
    expect(text).toContain('Ключевые стратегии');
    expect(text).toContain('Копить осколки');
    expect(text).toContain('Держать дистанцию');
  });

  it('метки героя: земли и статусы с человеческими названиями', () => {
    const text = mountTab().text();

    expect(text).toContain('Лёд');
    expect(text).toContain('Заморозка');
    expect(text).not.toContain('Осколки');
  });

  it('без тактики показывает заглушку вместо пустого блока', () => {
    const wrapper = mount(HeroTacticsTab, {
      props: { hero: { ...HERO, tactics: null } },
      global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
    });

    expect(wrapper.text()).toContain('Стратегия героя ещё не описана');
  });
});
