// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { default: ALoader } = await import('~/components/atoms/ALoader.vue');

describe('ALoader', () => {
  it('объявляет статус загрузки для скринридера', () => {
    const wrapper = mount(ALoader);

    expect(wrapper.find('[role="status"]').attributes('aria-live')).toBe('polite');
  });

  it('без текста не рисует подпись, с текстом — рисует', () => {
    expect(mount(ALoader, { props: { text: '' } }).find('p').exists()).toBe(false);

    const text = mount(ALoader, { props: { text: 'Данные' } }).find('p');
    expect(text.exists()).toBe(true);
    expect(text.text()).toContain('Данные');
  });
});
