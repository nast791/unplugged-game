// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: ACheckboxGroup } =
  await import('~/components/atoms/ACheckboxGroup.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const mountGroup = options =>
  mount(ACheckboxGroup, {
    ...options,
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
  });

const options = [
  { value: 'a', label: 'Первый' },
  { value: 'b', label: 'Второй' },
  { value: 'c', label: 'Недоступный', disabled: true },
];

describe('ACheckboxGroup', () => {
  it('ставит выбранный пункт по модели и добавляет новый', async () => {
    const wrapper = mountGroup({
      props: { options, modelValue: ['a'] },
    });
    const boxes = wrapper.findAll('[role="checkbox"]');

    expect(boxes[0].attributes('aria-checked')).toBe('true');
    expect(boxes[1].attributes('aria-checked')).toBe('false');

    await boxes[1].trigger('click');

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['a', 'b']]);
  });

  it('снимает отмеченный пункт', async () => {
    const wrapper = mountGroup({
      props: { options, modelValue: ['a', 'b'] },
    });

    await wrapper.findAll('[role="checkbox"]')[0].trigger('click');

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['b']]);
  });

  it('подпись группы и недоступный пункт доходят до разметки', () => {
    const wrapper = mountGroup({
      props: { options, label: 'Фильтр', modelValue: [] },
    });
    const group = wrapper.find('[role="group"]');
    const boxes = wrapper.findAll('[role="checkbox"]');

    expect(group.attributes('aria-label')).toBe('Фильтр');
    expect(boxes[2].attributes('disabled')).toBeDefined();
  });
});
