// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { useEffectChoicePause } from '../../../app/composables/game/useEffectChoicePause.js';
import { useEffectResultPause } from '../../../app/composables/game/useEffectResultPause.js';
import { effectChoiceHeld, effectResultHeld } from '../../../app/composables/game/useGameSession.js';

const mountPause = (view, finish, pause = useEffectChoicePause) => {
  const Host = defineComponent({
    setup() {
      pause({ view, finish });
      return () => h('div');
    },
  });
  return mount(Host);
};

describe('пауза выбора вариантов эффекта', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('выбор применяется через 1000 мс, а не сразу', () => {
    vi.useFakeTimers();
    const view = ref({ effect: { awaitingChoice: true, choiceReveal: { seq: 7 } } });
    const finish = vi.fn();
    const wrapper = mountPause(view, finish);

    expect(finish).not.toHaveBeenCalled();
    vi.advanceTimersByTime(999);
    expect(finish).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(finish).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  it('если выбор уже применили, таймер его не повторяет', async () => {
    vi.useFakeTimers();
    const view = ref({ effect: { awaitingChoice: true, choiceReveal: { seq: 7 } } });
    const finish = vi.fn();
    const wrapper = mountPause(view, finish);

    view.value = { effect: { awaitingChoice: false } };
    await Promise.resolve();
    vi.advanceTimersByTime(1000);

    expect(finish).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('выбор держит окна закрытыми, пока awaitingChoice есть хотя бы в одном состоянии', () => {
    expect(effectChoiceHeld({ hostState: {}, view: {} })).toBe(false);
    expect(
      effectChoiceHeld({
        hostState: { effect: { awaitingChoice: true } },
        view: { effect: { awaitingChoice: false } },
      }),
    ).toBe(true);
    expect(
      effectChoiceHeld({
        hostState: { effect: { awaitingChoice: false } },
        view: { effect: { awaitingChoice: true } },
      }),
    ).toBe(true);
  });

  it('пауза урона эффекта длится 2000 мс и не повторяется после применения', () => {
    vi.useFakeTimers();
    const view = ref({ effect: { awaitingResult: true, resultReveal: { seq: 3 } } });
    const finish = vi.fn();
    const wrapper = mountPause(view, finish, useEffectResultPause);

    vi.advanceTimersByTime(1999);
    expect(finish).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(finish).toHaveBeenCalledTimes(1);

    finish.mockClear();
    view.value = { effect: { awaitingResult: false } };
    vi.advanceTimersByTime(2000);
    expect(finish).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('урон эффекта держит окна закрытыми, пока awaitingResult есть в одном из состояний', () => {
    expect(effectResultHeld({ hostState: {}, view: {} })).toBe(false);
    expect(
      effectResultHeld({
        hostState: { effect: { awaitingResult: true } },
        view: { effect: { awaitingResult: false } },
      }),
    ).toBe(true);
    expect(
      effectResultHeld({
        hostState: { effect: { awaitingResult: false } },
        view: { effect: { awaitingResult: true } },
      }),
    ).toBe(true);
  });
});
