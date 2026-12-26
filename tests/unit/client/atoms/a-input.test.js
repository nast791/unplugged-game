// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: AInput } = await import('~/components/atoms/AInput.vue');

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('AInput', () => {
  it('numeric оставляет в значении только цифры', async () => {
    const wrapper = mount(AInput, { props: { numeric: true, modelValue: '' } });
    const input = wrapper.find('input');

    await input.setValue('12a3');

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['123']);
  });

  it('обычный ввод не чистит значение', async () => {
    const wrapper = mount(AInput, { props: { modelValue: '' } });

    await wrapper.find('input').setValue('1a');

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['1a']);
  });

  it('clear сбрасывает модель и возвращает фокус', async () => {
    const wrapper = mount(AInput, { props: { modelValue: '42' } });
    const focus = vi.spyOn(wrapper.find('input').element, 'focus');

    wrapper.vm.clear();
    await nextTick();

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['']);
    expect(focus).toHaveBeenCalled();
  });

  it('autofocus ставит фокус после монтирования', async () => {
    const focus = vi.spyOn(HTMLInputElement.prototype, 'focus');

    const wrapper = mount(AInput, { props: { autofocus: true } });
    await nextTick();

    expect(focus).toHaveBeenCalled();
    wrapper.unmount();
  });

  it('hint и error связаны с полем через aria-describedby', async () => {
    const wrapper = mount(AInput, {
      props: { hint: 'Подсказка', modelValue: '' },
    });
    const describedBy = wrapper.find('input').attributes('aria-describedby');

    expect(wrapper.find(`[id="${describedBy}"]`).text()).toContain('Подсказка');
    expect(wrapper.find('input').attributes('aria-invalid')).toBeUndefined();

    await wrapper.setProps({ error: 'Ошибка' });

    const errorId = wrapper.find('input').attributes('aria-describedby');
    expect(errorId).not.toBe(describedBy);
    expect(wrapper.find(`[id="${errorId}"]`).attributes('role')).toBe('alert');
    expect(wrapper.find('input').attributes('aria-invalid')).toBe('true');
  });
});
