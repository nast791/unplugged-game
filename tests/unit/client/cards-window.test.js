// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Молекула окна стопки: сама рисует модалку, шапку с заголовком и крестиком, тело и подвал —
 * слотами. Про руку, колоду и сброс ничего не знает.
 */
const { closeModal } = vi.hoisted(() => ({ closeModal: vi.fn() }));

vi.mock('~/composables/ui/useModal.js', () => ({ closeModal }));

vi.mock('~/components/atoms/AModal.vue', () => ({
  default: defineComponent({
    name: 'AModal',
    props: {
      name: { type: String, default: '' },
      title: { type: String, default: '' },
      closeBtn: { type: Boolean, default: true },
      ui: { type: Object, default: () => ({}) },
    },
    setup(props, { slots }) {
      return () =>
        h('section', { 'data-modal': props.name, 'data-title': props.title }, [
          h('header', slots.header?.()),
          h('div', { 'data-body': '' }, slots.default?.()),
          slots.footer ? h('footer', { 'data-footer': '' }, slots.footer()) : null,
        ]);
    },
  }),
}));

vi.mock('~/components/atoms/AClose.vue', () => ({
  default: defineComponent({
    name: 'AClose',
    props: { label: { type: String, default: 'Закрыть' } },
    setup(props, { emit }) {
      return () =>
        h('button', { 'aria-label': props.label, onClick: event => emit('click', event) });
    },
  }),
}));

const { default: CardsWindow } = await import('~/components/molecules/game/cards/CardsWindow.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const mountWindow = (slots = {}) =>
  mount(CardsWindow, {
    props: { name: 'deck', title: 'Колода: Амат', closeLabel: 'Закрыть колоду' },
    slots,
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
  });

describe('молекула CardsWindow', () => {
  it('рисует модалку с заголовком и телом', () => {
    const wrapper = mountWindow({ default: () => h('p', 'тело') });
    const modal = wrapper.find('[data-modal]');

    expect(modal.attributes('data-modal')).toBe('deck');
    expect(modal.attributes('data-title')).toBe('Колода: Амат');
    expect(modal.find('header').text()).toContain('Колода: Амат');
    expect(wrapper.find('[data-body]').text()).toContain('тело');
  });

  it('закрывает окно крестиком, а подвал пропускает только когда он передан', async () => {
    const wrapper = mountWindow({ footer: () => h('button', 'Подтвердить') });
    const close = wrapper.find('header button');

    expect(close.attributes('aria-label')).toBe('Закрыть колоду');
    await close.trigger('click');
    expect(closeModal).toHaveBeenCalledWith('deck');
    expect(wrapper.find('[data-footer]').text()).toContain('Подтвердить');

    expect(mountWindow().find('[data-footer]').exists()).toBe(false);
  });
});
