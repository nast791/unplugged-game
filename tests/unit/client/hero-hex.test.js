// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h } from 'vue';
import { HEART_ART } from '../../../app/constants/heart.js';
import { ACTION_ART, CONTROL_ART } from '../../../app/constants/rail.js';

/**
 * Гекс героя (`HeroHex`) — всё, что осталось от карточки героя на минимальном экране: аватар на весь
 * гексагон, золотая рамка у того, чей ход, рамка цвета команды у остальных, объёмное сердце с текущим
 * здоровьем внизу справа и такой же пузырёк счёта действий внизу слева у героя, чей ход.
 *
 * **Стороны равны:** форма режется полигоном `hex-side-clip` (вершины слева и справа на середине
 * высоты), и регулярным гексагоном она становится при ширине `2/√3` высоты. Отсюда пара утилит
 * `h-150 w-173`: 173 / 150 = 1,153, против 1,1547 у правильного шестиугольника.
 *
 * `HeroHex.vue` — SFC приложения: `computed` приходит автоимпортом Nuxt, поэтому кладём его в
 * `globalThis`, а `useUI` подменяем на настоящую склейку `cn`, как в тестах атомов.
 */
globalThis.computed = computed;

vi.mock('~/composables/ui/useUI', async () => {
  const { computed } = await import('vue');
  const { default: preset } = await import('../../../app/ui/hexagon.js');
  const { cn } = await import('../../../app/ui/cn.js');

  return {
    useUI: (key, localUi) => ({
      styles: computed(() => {
        const patch = (typeof localUi === 'function' ? localUi() : localUi) || {};
        const merged = { ...preset };
        for (const [slot, classes] of Object.entries(patch))
          merged[slot] = cn(preset[slot], classes);
        return merged;
      }),
    }),
  };
});

vi.mock('~/components/atoms/ATooltip.vue', async () => {
  const { Fragment, defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'ATooltip',
      props: {
        text: { type: String, default: '' },
        side: { type: String, default: 'top' },
        sideOffset: { type: Number, default: 6 },
        disabled: { type: Boolean, default: false },
      },
      setup(props, { slots }) {
        return () => h(Fragment, null, [slots.default?.(), slots.content?.()]);
      },
    }),
  };
});

vi.mock('~/components/atoms/APicture.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'APicture',
      props: {
        src: { type: String, default: '' },
        alt: { type: String, default: '' },
        ui: { type: Object, default: () => ({}) },
      },
      setup(props) {
        return () =>
          h('div', { 'data-picture': props.src, 'data-picture-img': props.ui.picture_img || '' });
      },
    }),
  };
});

const { default: HeroHex } =
  await import('../../../app/components/molecules/game/heroes/HeroHex.vue');

/**
 * `Icon` — глобальный компонент `@nuxt/icon`: вне Nuxt он падает на `useNuxtApp`, поэтому в тестах
 * подменяем его заглушкой (так же сделано в `hero-info.test.js`).
 */
const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup(props) {
    return () => h('span', { 'data-icon-name': props.name });
  },
});

const mountHex = (props = {}) =>
  mount(HeroHex, { props, global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } } });

const glowOf = wrapper => wrapper.element.firstElementChild;
const buttonOf = wrapper => glowOf(wrapper).firstElementChild;
const hexOf = wrapper => buttonOf(wrapper).firstElementChild;
const bodyOf = wrapper => hexOf(wrapper).lastElementChild;

describe('гекс героя', () => {
  it('показывает инициалы, когда аватара нет', () => {
    const wrapper = mountHex({ name: 'Снежная королева' });

    expect(wrapper.find('[data-picture]').exists()).toBe(false);
    expect(bodyOf(wrapper).textContent.trim()).toBe('СК');
  });

  it('держит сердце с текущим здоровьем внизу справа от гекса', () => {
    const wrapper = mountHex({ hp: 12 });
    const heart = wrapper.element.lastElementChild;
    const picture = heart.querySelector('[data-picture]');

    // сердце — та же картинка, что на фишке бойца, а не отдельная иконка
    expect(picture).not.toBeNull();
    expect(picture.getAttribute('data-picture')).toBe(HEART_ART);
    expect(heart.textContent.trim()).toBe('12');
  });

  it('не рисует сердце, когда здоровье не передали', () => {
    expect(mountHex().find('[data-picture]').exists()).toBe(false);
  });

  it('держит шарик счёта действий внизу слева, симметрично сердцу', () => {
    const wrapper = mountHex({ active: true, actionLeft: 1, actionTotal: 2 });
    const badge = wrapper.find('[data-action-badge]');
    const picture = badge.find('[data-picture]');

    expect(badge.exists()).toBe(true);
    // шар — картинка, а не иконка коллекции
    expect(picture.exists()).toBe(true);
    expect(picture.attributes('data-picture')).toBe(ACTION_ART);
    expect(badge.text()).toBe('1/2');
  });

  it('ставит метку управления: бот или человек', () => {
    const bot = mountHex({ control: 'ai' });
    const botBadge = bot.find('[data-control-badge]');

    expect(botBadge.exists()).toBe(true);
    expect(botBadge.attributes('aria-label')).toBe('Бот');
    expect(botBadge.find('[data-picture]').attributes('data-picture')).toBe(CONTROL_ART.ai);

    const human = mountHex({ control: 'human' });
    const humanBadge = human.find('[data-control-badge]');

    expect(humanBadge.exists()).toBe(true);
    expect(humanBadge.attributes('aria-label')).toBe('Человек');
    expect(humanBadge.find('[data-picture]').attributes('data-picture')).toBe(CONTROL_ART.human);

    expect(mountHex().find('[data-control-badge]').exists()).toBe(false);
  });

  it('не рисует счёт действий чужому герою и герою без счёта', () => {
    expect(mountHex({ actionLeft: 1, actionTotal: 2 }).find('[data-action-badge]').exists()).toBe(
      false,
    );
    expect(mountHex({ active: true }).find('[data-action-badge]').exists()).toBe(false);
    expect(
      mountHex({ active: true, actionLeft: 1, actionTotal: 0 })
        .find('[data-action-badge]')
        .exists(),
    ).toBe(false);
  });

  it('отдаёт клик наружу и имя для подписи', async () => {
    const wrapper = mountHex({ name: 'Анубис', label: 'Анубис: здоровье 14' });
    const button = buttonOf(wrapper);

    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('aria-label')).toBe('Анубис: здоровье 14');

    await wrapper.find('button').trigger('click');
    expect(wrapper.emitted('click')).toHaveLength(1);
  });

  it('в подсказке называет, кто за героем: бот или человек — серым и мельче', () => {
    const bot = mountHex({ name: 'Анубис', owner: 'бот' });
    expect(bot.text()).toContain('Анубис');
    expect(bot.find('[data-hex-owner]').text()).toBe('(бот)');
    expect(bot.find('[data-hex-owner]').classes()).toContain('text-dim');
    expect(bot.find('[data-hex-owner]').classes()).toContain('text-12');

    expect(mountHex({ name: 'Анубис', owner: 'Элисиф' }).find('[data-hex-owner]').text()).toBe(
      '(Элисиф)',
    );
    // имя не повторяется, если человек назвался именем героя
    expect(mountHex({ name: 'Анубис', owner: 'Анубис' }).find('[data-hex-owner]').exists()).toBe(
      false,
    );
  });

  it('подсказывает имя героя капсом и остаток действий, когда ход его', () => {
    const wrapper = mountHex({ name: 'Анубис', actions: 'Осталось действий: 2 из 3' });
    const title = wrapper.find('.uppercase');

    expect(title.text()).toBe('Анубис');
    expect(wrapper.text()).toContain('Осталось действий: 2 из 3');
  });

  it('в подсказке чужого героя нет счёта действий', () => {
    const wrapper = mountHex({ name: 'Анубис' });

    expect(wrapper.find('.uppercase').text()).toBe('Анубис');
    expect(wrapper.text()).not.toContain('Осталось действий');
  });

  it('красит рамку цветом команды, а у героя, чей ход, — золотом', () => {
    const idle = mountHex({ frameColor: '#22d3ee' });

    expect(idle.element.getAttribute('style')).toContain('--frame-color: #22d3ee');
    expect(idle.html()).toContain('bg-[var(--frame-color)]');
    expect(idle.html()).not.toContain('bg-gradient-to-b');

    const active = mountHex({ active: true, frameColor: '#22d3ee' });
    expect(active.html()).toContain('bg-gradient-to-b');
    expect(active.html()).not.toContain('bg-[var(--frame-color)]');
  });

  it('не рисует полосу группы по нижней грани', () => {
    expect(mountHex({ frameColor: '#22d3ee' }).find('[data-seat-group]').exists()).toBe(false);
  });
});
