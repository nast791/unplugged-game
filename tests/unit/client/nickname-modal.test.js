// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, ref, watch } from 'vue';

globalThis.computed = computed;
globalThis.ref = ref;
globalThis.watch = watch;
globalThis.nextTick = nextTick;

const state = vi.hoisted(() => ({
  profile: null,
  saveProfile: null,
  exitGame: null,
}));

vi.mock('~/composables/profile/useProfile.js', async () => {
  const { ref: makeRef } = await import('vue');
  state.profile = makeRef({ nick: '' });
  state.saveProfile = vi.fn(async ({ name }) => {
    state.profile.value = { ...state.profile.value, nick: name };
    return state.profile.value;
  });
  return {
    useProfile: () => ({ profile: state.profile, saveProfile: state.saveProfile }),
  };
});

vi.mock('~/composables/lobby/useExitScreen.js', () => {
  state.exitGame = vi.fn();
  return { useExitScreen: () => ({ exitGame: state.exitGame }) };
});

const { closeAllModals, isModalOpen, openModal } =
  await import('~/composables/ui/useModal.js');
const { default: NicknameModal } =
  await import('../../../app/components/profile/NicknameModal.vue');

const AModalStub = defineComponent({
  name: 'AModal',
  props: {
    name: { type: String, default: '' },
    closeBtn: { type: Boolean, default: true },
    closeOnOverlay: { type: Boolean, default: true },
    closeOnEscape: { type: Boolean, default: true },
  },
  setup(props, { slots }) {
    return () => {
      if (!isModalOpen(props.name)) return null;
      return h(
        'div',
        {
          'data-modal': props.name,
          'data-close-btn': String(props.closeBtn),
          'data-close-overlay': String(props.closeOnOverlay),
          'data-close-escape': String(props.closeOnEscape),
        },
        [slots.header?.(), slots.default?.(), slots.footer?.()],
      );
    };
  },
});

const AInputStub = defineComponent({
  name: 'AInput',
  props: { modelValue: { type: String, default: '' } },
  emits: ['update:modelValue'],
  setup(props, { emit, expose }) {
    const input = ref(null);
    expose({ focus: () => input.value?.focus() });
    return () =>
      h('input', {
        ref: input,
        value: props.modelValue,
        onInput: event => emit('update:modelValue', event.target.value),
      });
  },
});

const AButtonStub = defineComponent({
  name: 'AButton',
  props: { disabled: Boolean, loading: Boolean },
  emits: ['click'],
  setup(props, { slots, emit }) {
    return () =>
      h(
        'button',
        {
          type: 'button',
          disabled: props.disabled || props.loading,
          onClick: event => emit('click', event),
        },
        slots.default?.(),
      );
  },
});

const ModalHeaderStub = defineComponent({
  name: 'ModalHeader',
  setup: () => () => h('div'),
});

const ModalFooterStub = defineComponent({
  name: 'ModalFooter',
  props: { error: { type: String, default: '' } },
  setup(props, { slots }) {
    return () => h('footer', [props.error ? h('p', props.error) : null, slots.default?.()]);
  },
});

const mountModal = () =>
  mount(NicknameModal, {
    global: {
      stubs: {
        AModal: AModalStub,
        AInput: AInputStub,
        AButton: AButtonStub,
        ModalHeader: ModalHeaderStub,
        ModalFooter: ModalFooterStub,
      },
    },
  });

const openNickname = async () => {
  openModal('nickname');
  await nextTick();
};

beforeEach(() => {
  state.profile.value = { nick: '' };
  state.saveProfile.mockClear();
  state.exitGame.mockClear();
  closeAllModals();
});

describe('Окно обязательного никнейма', () => {
  it('без никнейма окно не закрывается ни крестиком, ни мимо, ни Esc', async () => {
    const wrapper = mountModal();
    await openNickname();

    const modal = wrapper.find('[data-modal="nickname"]');
    expect(modal.exists()).toBe(true);
    expect(modal.attributes('data-close-btn')).toBe('false');
    expect(modal.attributes('data-close-overlay')).toBe('false');
    expect(modal.attributes('data-close-escape')).toBe('false');
  });

  it('пустой никнейм сохранить нельзя, а введённый уходит без пробелов', async () => {
    const wrapper = mountModal();
    await openNickname();

    const buttons = wrapper.findAll('button');
    const save = buttons[1];
    const input = wrapper.find('input');
    expect(save.attributes('disabled')).toBeDefined();

    await input.setValue('   ');
    expect(save.attributes('disabled')).toBeDefined();

    await input.setValue('  Элисиф  ');
    expect(save.attributes('disabled')).toBeUndefined();

    await save.trigger('click');
    await flushPromises();

    expect(state.saveProfile).toHaveBeenCalledWith({ name: 'Элисиф' });
    expect(isModalOpen('nickname')).toBe(false);
  });

  it('«Отмена» выходит из игры и закрывает окно', async () => {
    const wrapper = mountModal();
    await openNickname();

    await wrapper.findAll('button')[0].trigger('click');

    expect(state.exitGame).toHaveBeenCalledTimes(1);
    expect(isModalOpen('nickname')).toBe(false);
  });
});
