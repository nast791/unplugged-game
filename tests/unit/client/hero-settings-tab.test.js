// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, onMounted, ref } from 'vue';

/**
 * Вкладка «Настройки» — события косметики: клик по варианту сохраняет выбор в профиль.
 * Сам вид (гекс, рамка, галка) проверяется глазами; здесь — связка «вариант → профиль».
 */
globalThis.computed = computed;
globalThis.ref = ref;
globalThis.onMounted = onMounted;

const state = vi.hoisted(() => ({
  profile: null,
  save: null,
  load: null,
}));

vi.mock('~/composables/profile/useProfile.js', async () => {
  const { ref: makeRef } = await import('vue');
  state.profile = makeRef({
    heroCosmetics: {
      avatars: { anubis: 'default' },
      cardBacks: { anubis: 'default' },
    },
  });
  state.save = vi.fn(async ({ heroId, category, optionId }) => {
    const current = state.profile.value.heroCosmetics ?? {};
    state.profile.value = {
      ...state.profile.value,
      heroCosmetics: {
        ...current,
        [category]: { ...(current[category] ?? {}), [String(heroId)]: String(optionId) },
      },
    };
    return state.profile.value;
  });
  state.load = vi.fn(async () => state.profile.value);
  return {
    useProfile: () => ({
      profile: state.profile,
      load: state.load,
      saveHeroCosmetic: state.save,
    }),
  };
});

vi.mock('~/components/game/GameHeroHex.vue', async () => {
  const { defineComponent: define, h: create } = await import('vue');
  return {
    default: define({
      name: 'GameHeroHex',
      inheritAttrs: false,
      props: {
        portrait: { type: String, default: '' },
        color: { type: String, default: '' },
        label: { type: String, default: '' },
      },
      emits: ['click'],
      setup(props, { emit }) {
        return () =>
          create('button', {
            type: 'button',
            'data-game-hex': props.label,
            'data-portrait': props.portrait,
            'data-color': props.color,
            onClick: event => emit('click', event),
          });
      },
    }),
  };
});

vi.mock('~/components/atoms/AHelp.vue', async () => {
  const { defineComponent: define, h: create } = await import('vue');
  return {
    default: define({
      name: 'AHelp',
      props: { text: { type: String, default: '' } },
      setup(props) {
        return () => create('span', { 'data-help': props.text });
      },
    }),
  };
});

vi.mock('~/components/atoms/APicture.vue', async () => {
  const { defineComponent: define, h: create } = await import('vue');
  return {
    default: define({
      name: 'APicture',
      props: { src: { type: String, default: '' } },
      setup(props) {
        return () => create('img', { src: props.src, alt: '' });
      },
    }),
  };
});

vi.mock('~/composables/ui/useUI', async importOriginal => {
  const actual = await importOriginal();
  const { computed: makeComputed } = await import('vue');
  return {
    ...actual,
    useUI: () => ({ styles: makeComputed(() => ({})) }),
  };
});

const { default: HeroSettingsTab } =
  await import('../../../app/components/heroes/HeroSettingsTab.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: () => () => h('span'),
});

const hero = {
  id: 'anubis',
  name: 'Анубис',
  color: '#EDC9AF',
  cosmetics: {
    avatars: [
      { id: 'default', image: '/default-avatar.webp', label: 'Основной' },
      { id: 'reward', image: '/reward-avatar.webp', label: 'Награда' },
    ],
    cardBacks: [
      { id: 'default', image: '/default-back.webp', label: 'Стандартная' },
      { id: 'shop', image: '/shop-back.webp', label: 'Магазин' },
    ],
    finishers: [],
  },
};

let wrapper = null;

beforeEach(() => {
  state.profile.value = {
    heroCosmetics: {
      avatars: { anubis: 'default' },
      cardBacks: { anubis: 'default' },
    },
  };
  state.save.mockClear();
  state.load.mockClear();
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
});

const mountTab = () => {
  wrapper = mount(HeroSettingsTab, {
    props: { hero },
    global: { components: { Icon: IconStub }, stubs: { NuxtIcon: IconStub } },
  });
  return wrapper;
};

describe('вкладка «Настройки» карточки героя', () => {
  it('клик по аватару сохраняет выбор в профиль', async () => {
    const tab = mountTab();
    await flushPromises();

    await tab.find('[data-hero-avatar="reward"] button').trigger('click');
    await flushPromises();

    expect(state.save).toHaveBeenCalledWith({
      heroId: 'anubis',
      category: 'avatars',
      optionId: 'reward',
    });
    expect(state.profile.value.heroCosmetics.avatars.anubis).toBe('reward');
  });

  it('клик по рубашке сохраняет выбор в профиль', async () => {
    const tab = mountTab();
    await flushPromises();

    await tab.find('[data-hero-card-back="shop"]').trigger('click');
    await flushPromises();

    expect(state.save).toHaveBeenCalledWith({
      heroId: 'anubis',
      category: 'cardBacks',
      optionId: 'shop',
    });
    expect(state.profile.value.heroCosmetics.cardBacks.anubis).toBe('shop');
  });
});
