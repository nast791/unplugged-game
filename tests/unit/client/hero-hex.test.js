// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h } from 'vue';
import { HEX_PLATE_COLOR, SEAT_GROUP_COLORS } from '../../../shared/constants/tuning.js';
import { HEART_ART } from '../../../app/constants/heart.js';
import { ACTION_ART } from '../../../app/constants/rail.js';

/**
 * Гекс героя (`HeroHex`) — всё, что осталось от карточки героя на минимальном экране: аватар на весь
 * гексагон, золотая рамка у того, чей ход, рамка цвета героя у остальных, объёмное сердце с текущим
 * здоровьем внизу справа и такой же пузырёк счёта действий внизу слева у героя, чей ход.
 *
 * **Стороны равны:** форма режется полигоном `hex-side-clip` (вершины слева и справа на середине
 * высоты), и регулярным гексагоном она становится при ширине `2/√3` высоты. Отсюда пара утилит
 * `h-150 w-173`: 173 / 150 = 1,153, против 1,1547 у правильного шестиугольника.
 *
 * `HeroHex.vue` — SFC приложения: `computed` приходит автоимпортом Nuxt, поэтому кладём его в
 * `globalThis`, а `useUI` подменяем на настоящую склейку `cn`, как в `hexagon.test.js`.
 */
globalThis.computed = computed;

vi.mock('~/svg/game/effect.svg', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'EffectIcon',
      setup() {
        return () => h('svg', { 'data-effect-circle': 'true' });
      },
    }),
  };
});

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

const RATIO = 2 / Math.sqrt(3);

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
const frameOf = wrapper => hexOf(wrapper).firstElementChild;
const bodyOf = wrapper => hexOf(wrapper).lastElementChild;

const sizeOf = wrapper => {
  const width = wrapper.classes().find(name => /^w-\d+$/.test(name));
  const height = wrapper.classes().find(name => /^h-\d+$/.test(name));
  return { width: Number(width.slice(2)), height: Number(height.slice(2)) };
};

describe('гекс героя', () => {
  it('держит аватар на весь гексагон, обрезанный его формой', () => {
    const wrapper = mountHex({ portrait: 'anubis.webp', name: 'Анубис' });
    const picture = bodyOf(wrapper).querySelector('[data-picture]');

    expect(picture.getAttribute('data-picture')).toBe('anubis.webp');
    expect(picture.classList).toContain('size-full');
    expect(bodyOf(wrapper).classList).toContain('hex-side-clip');
  });

  it('вписывает кадр целиком, как на странице героев: в широком гексе арт не режется', () => {
    const wrapper = mountHex({ portrait: 'dorothy.webp', name: 'Дороти' });
    const picture = bodyOf(wrapper).querySelector('[data-picture]');

    expect(picture.getAttribute('data-picture-img')).toBe('object-contain');
  });

  it('держит все шесть сторон равными: ширина — 2/√3 высоты', () => {
    const { width, height } = sizeOf(mountHex());

    expect(width / height).toBeCloseTo(RATIO, 2);
  });

  it('обводит золотом героя, чей ход', () => {
    const frame = frameOf(mountHex({ active: true }));

    expect([...frame.classList]).toEqual(
      expect.arrayContaining(['bg-gradient-to-b', 'from-[#fff3d6]', 'to-[#f2d29a]']),
    );
    expect(frame.classList).not.toContain('bg-accent');
    expect(frame.classList).not.toContain('bg-[var(--hero-color)]');
    expect(frame.classList).not.toContain('animate-pulse');
  });

  it('окружает гекс золотым свечением, когда ход его', () => {
    const glow = '--color-gold-soft';
    const styleOf = element => element.getAttribute('style') ?? '';

    expect(styleOf(glowOf(mountHex({ active: true })))).toContain(glow);
    expect(styleOf(glowOf(mountHex({ color: '#e5c07b' })))).not.toContain(glow);
  });

  it('красит рамку цветом героя, когда ход не его', () => {
    const wrapper = mountHex({ color: '#e5c07b' });
    const frame = frameOf(wrapper);

    expect(frame.classList).toContain('bg-[var(--hero-color)]');
    expect(frame.classList).not.toContain('bg-accent');
    expect(frame.classList).not.toContain('via-gold-soft');
    expect(wrapper.attributes('style')).toContain('--hero-color: #e5c07b');
  });

  it('гасит аватар убитого героя, а живого оставляет цветным', () => {
    const dead = mountHex({ portrait: 'anubis.webp', dead: true });

    expect(dead.find('[data-picture]').classes()).toContain('grayscale');
    expect(mountHex({ portrait: 'anubis.webp' }).find('[data-picture]').classes()).not.toContain(
      'grayscale',
    );
  });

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
    expect(heart.className).toContain('-right-2');
    expect(heart.className).toContain('-bottom-6');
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
    expect(badge.classes()).toContain('-left-2');
    expect(badge.classes()).toContain('-bottom-6');
    expect(badge.classes()).toContain('size-46');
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
    expect(button.classList).toContain('hex-side-clip');
    expect(button.getAttribute('aria-label')).toBe('Анубис: здоровье 14');

    await wrapper.find('button').trigger('click');
    expect(wrapper.emitted('click')).toHaveLength(1);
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

  it('рисует круг эффекта в верхнем левом углу — только когда эффект действует', () => {
    expect(mountHex().find('[data-effect-badge]').exists()).toBe(false);
    expect(mountHex({ effects: [] }).find('[data-effect-badge]').exists()).toBe(false);

    const wrapper = mountHex({
      effects: [{ id: 'handLimit', title: 'Лимит руки снижен', text: 'Снижен до 5' }],
    });
    const badge = wrapper.find('[data-effect-badge]');

    expect(badge.exists()).toBe(true);
    // объёмный лиловый круг тем же приёмом, что сердце и счёт действий, и заметная иконка поверх:
    // белого круга с тонкой искрой больше нет (найдено владельцем)
    expect(badge.classes()).toEqual(expect.arrayContaining(['size-46']));
    expect(badge.classes()).not.toContain('bg-white');
    expect(badge.find('[data-effect-circle]').exists()).toBe(true);
    expect(badge.find('[data-icon-name="lucide:zap"]').exists()).toBe(true);
    // угол верхний левый, но внутрь гекса: над ним висят карты-кнопки «i» и стопок (`-top-45`, высота 38),
    // и круг не должен на них налезать
    expect(badge.classes()).toContain('top-0');
    expect(badge.classes()).toContain('-left-2');
    expect(badge.classes()).not.toContain('-top-6');
  });

  it('держит общую плашку под аватаром, а цвет группы рисует линией по нижней грани', () => {
    const [cyan, violet] = SEAT_GROUP_COLORS;
    const plateOf = props =>
      mountHex({ portrait: 'anubis.webp', ...props })
        .find('[data-picture]')
        .attributes('style') ?? '';

    // плашка одна на всех: цвет группы в неё не попадает
    expect(plateOf({ groupColor: violet })).toContain(HEX_PLATE_COLOR);
    expect(plateOf({ groupColor: violet })).not.toContain(violet);
    expect(plateOf({})).toContain(HEX_PLATE_COLOR);

    // а линия группы — в её цвете
    const lineOf = props =>
      mountHex({ portrait: 'anubis.webp', ...props })
        .find('[data-seat-group]')
        .attributes('style') ?? '';

    expect(lineOf({ groupColor: cyan })).toContain(cyan);
    expect(lineOf({ groupColor: violet })).toContain(violet);
    expect(lineOf({ groupColor: violet })).not.toContain(cyan);
  });

  it('не рисует линию группы, когда цвет не передан', () => {
    expect(mountHex({ portrait: 'anubis.webp' }).find('[data-seat-group]').exists()).toBe(false);
  });

  it('перечисляет в подсказке круга все действующие эффекты', () => {
    const wrapper = mountHex({
      effects: [
        { id: 'handLimit', text: 'Снижен лимит карт в руке до 5' },
        { id: 'skill', text: 'Действует умение «Вечная мерзлота»' },
      ],
    });
    const tips = wrapper
      .findAllComponents({ name: 'ATooltip' })
      .map(component => component.props('text'));

    expect(tips).toContain('Снижен лимит карт в руке до 5\nДействует умение «Вечная мерзлота»');
  });
});
