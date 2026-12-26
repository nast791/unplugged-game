// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: AModal } = await import('~/components/atoms/AModal.vue');
const { closeAllModals, closeModal, isModalOpen, openModal } =
  await import('~/composables/ui/useModal');

const NAME = 'atom-modal';

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const settle = async () => {
  await nextTick();
  await new Promise(resolve => requestAnimationFrame(resolve));
  await nextTick();
};

const mountModal = props =>
  mount(AModal, {
    props: { name: NAME, title: 'Заголовок', ...props },
    slots: { default: () => h('p', { 'data-body': '' }, 'Тело') },
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
    attachTo: document.body,
  });

const dialog = () => document.querySelector('[role="dialog"]');

beforeEach(() => {
  closeAllModals();
  document.body.innerHTML = '';
});

afterEach(() => {
  closeAllModals();
  document.body.innerHTML = '';
});

describe('AModal', () => {
  it('открывается и закрывается по реестру, отдаёт пейлоад', async () => {
    const wrapper = mountModal();
    expect(dialog()).toBeNull();

    openModal(NAME, { id: 7 });
    await settle();

    expect(dialog()).not.toBeNull();
    expect(dialog().textContent).toContain('Тело');
    expect(wrapper.vm.payload).toEqual({ id: 7 });
    expect(wrapper.emitted('openChange')?.at(-1)).toEqual([true]);

    closeModal(NAME);
    await settle();

    expect(dialog()).toBeNull();
    expect(wrapper.emitted('openChange')?.at(-1)).toEqual([false]);
    wrapper.unmount();
  });

  it('запись в реестре до монтирования открывает окно сразу', async () => {
    openModal(NAME);
    const wrapper = mountModal();
    await settle();

    expect(dialog()).not.toBeNull();
    expect(isModalOpen(NAME)).toBe(true);
    wrapper.unmount();
  });

  it('ошибка показывается в подвале окна', async () => {
    const wrapper = mountModal({ error: 'Ошибка' });
    openModal(NAME);
    await settle();

    expect(dialog().querySelector('[role="alert"]').textContent).toContain('Ошибка');
    wrapper.unmount();
  });

  it('Escape закрывает окно, если запрет не включён', async () => {
    const wrapper = mountModal();
    openModal(NAME);
    await settle();

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await settle();

    expect(dialog()).toBeNull();
    expect(wrapper.emitted('openChange')?.at(-1)).toEqual([false]);
    wrapper.unmount();
  });

  it('closeOnEscape=false оставляет окно открытым по Escape', async () => {
    const wrapper = mountModal({ closeOnEscape: false });
    openModal(NAME);
    await settle();

    const escape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(escape);
    await settle();

    expect(escape.defaultPrevented).toBe(true);
    expect(dialog()).not.toBeNull();
    expect(wrapper.emitted('openChange')?.at(-1)).toEqual([true]);
    wrapper.unmount();
  });
});
