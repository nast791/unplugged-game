// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: ARadioGroup } = await import('~/components/atoms/ARadioGroup.vue');

const options = [
  { value: 'a', label: 'Первый' },
  { value: 'b', label: 'Второй' },
  { value: 'c', label: 'Недоступный', disabled: true },
];

describe('ARadioGroup', () => {
  it('рисует варианты, отмечает выбранный и сообщает о смене', async () => {
    const wrapper = mount(ARadioGroup, {
      props: { options, modelValue: 'a' },
    });
    const radios = wrapper.findAll('[role="radio"]');

    expect(radios.map(radio => radio.text())).toEqual(options.map(option => option.label));
    expect(radios[0].attributes('aria-checked')).toBe('true');
    expect(radios[1].attributes('aria-checked')).toBe('false');

    await radios[1].trigger('click');

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['b']);
  });

  it('inline меняет ориентацию группы, label становится её именем', () => {
    const wrapper = mount(ARadioGroup, {
      props: { options, inline: true, label: 'Группа' },
    });
    const group = wrapper.find('[role="radiogroup"]');

    expect(group.attributes('aria-orientation')).toBe('horizontal');
    expect(wrapper.text()).toContain('Группа');
  });

  it('disabled отключает всю группу', () => {
    const wrapper = mount(ARadioGroup, {
      props: { options, disabled: true },
    });

    expect(
      wrapper.findAll('[role="radio"]').every(radio => radio.attributes('disabled') !== undefined),
    ).toBe(true);
  });
});
