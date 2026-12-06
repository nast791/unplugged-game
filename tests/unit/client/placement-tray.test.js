// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';

/**
 * Полка расстановки: над кнопкой «Завершить» стоят аватарки тех, кого **мне** ещё надо поставить.
 * Ждущий боец — голубое кольцо (`border-info`) и мигающая подсветка (`placement-blink`), у выбранной
 * аватарки — светлое золото (`border-gold-light`, новый акцент); клик выбирает бойца, захват мышью —
 * выбирает и тащит его на клетку (клетку под курсором считает доска).
 *
 * `PlacementTray.vue` — SFC приложения: `computed`/`cn` приходят автоимпортами Nuxt, в тесте кладём
 * `computed` в `globalThis` до импорта компонента (так же, как `player-card.test.js`).
 */
globalThis.computed = computed;

vi.mock('~/composables/ui/useUI', async importOriginal => {
  const { computed, toValue } = await import('vue');
  const actual = await importOriginal();
  const avatar = (await import('../../../app/ui/avatar.js')).default;

  return {
    ...actual,
    useUI: (key, localUi) => ({
      styles: computed(() => actual.resolveUiStyles(avatar, toValue(localUi))),
    }),
  };
});

// Состояние партии полка читает из сессии: в тесте она своя, с двумя непоставленными бойцами.
vi.mock('~/composables/game/useGameSession.js', async () => {
  const { ref } = await import('vue');
  const session = {
    placementFighters: ref([]),
    selectedFighterId: ref(null),
    selectFighter: id => {
      session.selectedFighterId.value = String(id);
    },
  };
  return { useGameSession: () => session, session };
});

// Тултип — своя обвязка reka-ui: в тесте от него нужен только текст подсказки на самой аватарке.
vi.mock('~/components/atoms/ATooltip.vue', async () => {
  const { defineComponent, h, mergeProps } = await import('vue');
  return {
    default: defineComponent({
      name: 'ATooltip',
      props: { text: { type: String, default: '' } },
      setup(props, { slots, attrs }) {
        return () => h('div', mergeProps(attrs, { 'data-tooltip': props.text }), slots.default?.());
      },
    }),
  };
});

const { session } = await import('~/composables/game/useGameSession.js');
const { default: PlacementTray } =
  await import('../../../app/components/molecules/game/heroes/PlacementTray.vue');

const fighter = (id, name, image = '') => ({
  id,
  name,
  image,
  type: 'assistant',
  currentHp: 1,
  startHp: 1,
});

const setFighters = fighters => {
  session.placementFighters.value = fighters;
  session.selectedFighterId.value = null;
};

beforeEach(() => setFighters([fighter('amat', 'Амат'), fighter('harpies_1', 'Гарпия')]));

const mountTray = () => mount(PlacementTray);

/** Аватарки полки — единственные перетаскиваемые узлы: по этому признаку их и находим. */
const avatars = wrapper => wrapper.findAll('[draggable="true"]');

/** Событие захвата с поддельным `dataTransfer`: happy-dom своего не даёт. */
const dragStart = (element, dataTransfer) => {
  const event = new Event('dragstart', { bubbles: true });
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
  element.dispatchEvent(event);
};

describe('PlacementTray: кого ещё ставить', () => {
  it('без непоставленных бойцов полки нет', () => {
    setFighters([]);
    expect(mountTray().findAll('[draggable="true"]')).toHaveLength(0);
  });

  it('рисует аватарку на каждого бойца с подсказкой', () => {
    const wrapper = mountTray();

    expect(avatars(wrapper)).toHaveLength(2);
    expect(
      avatars(wrapper)[0].element.closest('[data-tooltip]').getAttribute('data-tooltip'),
    ).toContain('Амат');
  });

  it('показывает на полке арт бойца, а не только инициалы', () => {
    setFighters([
      fighter('dorothy', 'Дороти', '/api/content/heroes/dorothy/images/avatar-dorothy.webp'),
      fighter('toto', 'Тото', '/api/content/heroes/dorothy/images/avatar-toto.webp'),
    ]);

    const pictures = mountTray().findAll('img');

    expect(pictures).toHaveLength(2);
    expect(pictures[1].attributes('src')).toBe(
      '/api/content/heroes/dorothy/images/avatar-toto.webp',
    );
  });

  it('клик по аватарке выбирает бойца', async () => {
    const wrapper = mountTray();

    await avatars(wrapper)[1].trigger('click');

    expect(session.selectedFighterId.value).toBe('harpies_1');
  });

  /**
   * Новый акцент выбора — светлое золото `#f2d29a` (`--color-gold-light`): выбранная аватарка
   * выделяется золотым кольцом и золотым свечением, а не прежним коралловым (решение владельца).
   */
  it('выбранная аватарка обведена светлым золотом, а ждущая — голубым', async () => {
    const wrapper = mountTray();
    const [waiting, picked] = avatars(wrapper);

    expect(waiting.classes()).toContain('border-info');
    expect(waiting.classes()).toContain('placement-blink');

    await picked.trigger('click');

    expect(picked.classes()).toContain('border-gold-light');
    expect(picked.classes()).not.toContain('border-accent');
    expect(picked.classes().join(' ')).toContain('--color-gold-light');
  });
});

describe('PlacementTray: перетаскивание', () => {
  it('захват аватарки выбирает бойца и кладёт его id в буфер обмена перетаскивания', async () => {
    const wrapper = mountTray();
    const setData = vi.fn();
    const dataTransfer = { setData, effectAllowed: '' };

    dragStart(avatars(wrapper)[0].element, dataTransfer);

    expect(session.selectedFighterId.value).toBe('amat');
    expect(setData).toHaveBeenCalledWith('text/plain', 'amat');
    expect(dataTransfer.effectAllowed).toBe('move');
  });

  it('без dataTransfer захват не падает: боец всё равно становится активным', async () => {
    const wrapper = mountTray();

    expect(() => dragStart(avatars(wrapper)[1].element, undefined)).not.toThrow();
    expect(session.selectedFighterId.value).toBe('harpies_1');
  });
});
