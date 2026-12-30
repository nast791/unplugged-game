// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, ref } from 'vue';

/**
 * Шторка героя живёт **на экране партии**, а не внутри полосы с рукой (`pages/game.vue`), и открывается
 * записью в реестре модалок (`openModal('heroDetails', playerId)` из карточки героя).
 *
 * Здесь проверяется связка «реестр → пейлоад → карточка»: без записи окна нет, запись открывает героя из
 * пейлоада, смена пейлоада меняет героя, закрытие убирает запись. Сам каркас окна (оверлей, Esc, фокус) —
 * атом `AModal`, поэтому в тесте он подменён шторкой, которая, как и настоящий, живёт по реестру.
 *
 * `HeroDetailsModal.vue` — SFC приложения: `computed`/`ref` приходят автоимпортами Nuxt, в тесте кладём
 * их в `globalThis` до импорта компонента (так же, как `player-card.test.js`).
 */
globalThis.computed = computed;
globalThis.ref = ref;

vi.mock('~/composables/api/heroes.js', async () => {
  const { computed: makeComputed, ref: makeRef, toValue } = await import('vue');
  const HEROES = {
    dorothy: {
      id: 'dorothy',
      name: 'Дороти',
      fighters: [{ id: 'dorothy', name: 'Дороти', type: 'hero', hp: 10, move: 2, attackRange: 1 }],
      items: [],
      terrainAffinity: [],
      statuses: [],
    },
    anubis: {
      id: 'anubis',
      name: 'Анубис',
      fighters: [{ id: 'anubis', name: 'Анубис', type: 'hero', hp: 15, move: 2, attackRange: 2 }],
      items: [],
      terrainAffinity: [],
      statuses: [],
    },
  };
  return {
    useHeroQuery: id => ({
      data: makeComputed(() => HEROES[String(toValue(id) ?? '')] ?? null),
      isPending: makeRef(false),
      isError: makeRef(false),
    }),
    useHeroPacks: () => ({
      load: () => Promise.resolve({}),
      heroPack: () => null,
    }),
  };
});

vi.mock('~/composables/game/useGameView.js', async () => {
  const { ref: makeRef } = await import('vue');
  return { useGameView: () => ({ view: makeRef(null) }) };
});

/** Каркас-атом: тот же контракт, что у `AModal` — видно только то, что лежит в реестре. */
vi.mock('~/components/atoms/AModal.vue', async () => {
  const vue = await import('vue');
  const { useIsModalOpen } = await import('~/composables/ui/useModal.js');

  return {
    default: defineComponent({
      name: 'AModal',
      props: {
        name: { type: String, default: '' },
        title: { type: String, default: '' },
        closeBtn: { type: Boolean, default: true },
        ui: { type: Object, default: () => ({}) },
      },
      setup(props, { slots }) {
        const open = useIsModalOpen(() => props.name);
        return () =>
          open.value
            ? h(
                'section',
                { role: 'dialog', 'aria-modal': 'true', 'aria-label': props.title },
                [slots.header?.(), slots.default?.()],
              )
            : null;
      },
    }),
  };
});

const { closeAllModals, closeModal, getModalPayload, isModalOpen, openModal } =
  await import('~/composables/ui/useModal.js');

const { default: HeroDetailsModal } =
  await import('../../../app/components/heroes/HeroDetailsModal.vue');

/** Тело карточки в тесте не нужно — важны только кнопки в слоте действий. */
const stub = name =>
  defineComponent({
    name,
    setup(_props, { slots }) {
      return () =>
        h('div', { 'data-stub': name }, [slots.default?.(), slots.actions?.()]);
    },
  });

const buttonStub = defineComponent({
  name: 'AClose',
  props: { label: { type: String, default: 'Закрыть' } },
  setup(props, { emit }) {
    return () =>
      h('button', { 'aria-label': props.label, onClick: event => emit('click', event) });
  },
});

const mountSheet = () =>
  mount(HeroDetailsModal, {
    global: {
      stubs: {
        AClose: buttonStub,
        ALoader: stub('ALoader'),
        HeroCardContent: stub('HeroCardContent'),
        NuxtIcon: stub('NuxtIcon'),
      },
    },
  });

const dialog = wrapper => wrapper.find('[role="dialog"]');

beforeEach(() => closeAllModals());

describe('HeroDetailsModal: открытие и закрытие через реестр', () => {
  it('без пейлоада шторки нет', () => {
    const wrapper = mountSheet();

    expect(dialog(wrapper).exists()).toBe(false);
  });

  it('запись в реестре открывает шторку героя из пейлоада', async () => {
    const wrapper = mountSheet();

    openModal('heroDetails', 'dorothy');
    await wrapper.vm.$nextTick();

    expect(dialog(wrapper).exists()).toBe(true);
    expect(dialog(wrapper).attributes('aria-label')).toBe('Дороти');
    // шторка держится открытой, пока её не закрыли: полоса с рукой в это время скрыта
    expect(isModalOpen('heroDetails')).toBe(true);
  });

  it('смена пейлоада меняет героя', async () => {
    const wrapper = mountSheet();

    openModal('heroDetails', 'dorothy');
    await wrapper.vm.$nextTick();
    openModal('heroDetails', 'anubis');
    await wrapper.vm.$nextTick();

    expect(dialog(wrapper).attributes('aria-label')).toBe('Анубис');
  });

  it('крестик в карточке закрывает шторку и убирает запись', async () => {
    const wrapper = mountSheet();

    openModal('heroDetails', 'dorothy');
    await wrapper.vm.$nextTick();
    await wrapper.find('[data-stub="HeroCardContent"] button').trigger('click');
    await wrapper.vm.$nextTick();

    expect(dialog(wrapper).exists()).toBe(false);
    expect(isModalOpen('heroDetails')).toBe(false);
  });

  it('закрытие через реестр снимает и шторку, и пейлоад — полоса возвращается', async () => {
    const wrapper = mountSheet();

    openModal('heroDetails', 'dorothy');
    await wrapper.vm.$nextTick();
    closeModal('heroDetails');
    await wrapper.vm.$nextTick();

    expect(dialog(wrapper).exists()).toBe(false);
    expect(isModalOpen('heroDetails')).toBe(false);
    expect(getModalPayload('heroDetails')).toBeUndefined();
  });
});
