// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: ADropdown } = await import('~/components/atoms/ADropdown.vue');

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

const items = [
  { heading: 'Раздел' },
  { separator: true },
  { id: 'edit', label: 'Изменить', icon: 'lucide:pencil' },
  { id: 'remove', label: 'Удалить', disabled: true },
];

const settle = async () => {
  await nextTick();
  await nextTick();
};

const menuItems = () => [...document.querySelectorAll('[role="menuitem"]')];

const mountDropdown = () =>
  mount(ADropdown, {
    props: { items },
    slots: {
      trigger: () =>
        h('button', { type: 'button', 'data-trigger': '' }, 'Открыть'),
    },
    global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
    attachTo: document.body,
  });

afterEach(() => {
  document.body.innerHTML = '';
});

describe('ADropdown', () => {
  it('раскрывает пункты и сообщает выбранный', async () => {
    const wrapper = mountDropdown();
    const trigger = wrapper.find('[data-trigger]');

    await trigger.trigger('click', { button: 0 });
    await settle();

    const labels = menuItems().map(item => item.textContent.trim());
    expect(labels).toEqual(['Изменить', 'Удалить']);

    menuItems()[0].click();
    await settle();

    expect(wrapper.emitted('select')?.[0]?.[0]).toEqual(items[2]);
    wrapper.unmount();
  });

  it('недоступный пункт не выбирается', async () => {
    const wrapper = mountDropdown();

    await wrapper.find('[data-trigger]').trigger('click', { button: 0 });
    await settle();

    const disabled = menuItems()[1];
    expect(disabled.getAttribute('aria-disabled')).toBe('true');

    disabled.click();
    await settle();

    expect(wrapper.emitted('select')).toBeUndefined();
    wrapper.unmount();
  });
});
