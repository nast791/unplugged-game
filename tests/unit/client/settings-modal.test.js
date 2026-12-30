// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, reactive, ref, watch } from 'vue';

/**
 * Окно настроек: **фон стола** (плитки), **скорость анимации** (быстро / средне / медленно) и
 * переключатель **названий земель при наведении**. Ничего не применяется по клику: правки копятся
 * в черновике и уходят в настройки только по «Сохранить»; закрыли окно без кнопки — настройки прежние.
 *
 * `SettingsModal.vue` — SFC приложения: `computed`/`ref`/`reactive`/`watch` приходят автоимпортами Nuxt,
 * в тесте кладём их в `globalThis` до импорта компонента (так же, как `table-setup-loading.test.js`).
 * Состояние читаем в `document.body`: окно уезжает туда порталом reka-ui.
 */
globalThis.computed = computed;
globalThis.ref = ref;
globalThis.reactive = reactive;
globalThis.watch = watch;

// Настоящий `useUI` читает конфиг приложения (`app.config.js`), которого в тесте нет: классы пресетов
// этой проверке не нужны — она про выбор и запись настройки.
vi.mock('~/composables/ui/useUI', async importOriginal => {
  const { computed: computedFn } = await import('vue');
  const actual = await importOriginal();
  return { ...actual, useUI: () => ({ styles: computedFn(() => ({})) }) };
});

// Список фонов — контент с сервера: в пробе он приходит из `server/content/backgrounds`, без запроса.
vi.mock('~/composables/api/backgrounds.js', async () => {
  const { useBackgroundsMock } = await import('../../support/backgrounds-mock.js');
  return { useBackgrounds: useBackgroundsMock };
});

const { backgrounds } = await import('../../../server/content/backgrounds/index.js');

/**
 * Плитка фона — `APicture` (`useImage` живёт в Nuxt): в тесте важно, что она получила адрес кадра,
 * а не как рисует провайдер картинок.
 */
vi.mock('~/components/atoms/APicture.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'APicture',
      props: { src: { type: String, default: '' }, alt: { type: String, default: '' } },
      setup(props) {
        return () => h('img', { src: props.src, alt: props.alt });
      },
    }),
  };
});

// Тот же путь импорта, что внутри компонента (`useModal`, без расширения): иначе модулей реестра
// окажется два и `openModal` в тесте не откроет окно компонента.
const { closeAllModals, closeModal, isModalOpen, openModal } =
  await import('~/composables/ui/useModal');
const { useSettings } = await import('~/composables/settings/useSettings.js');
const { default: SettingsModal } =
  await import('../../../app/components/settings/SettingsModal.vue');

const STORAGE_KEY = 'unplugged.settings.v1';

const IconStub = defineComponent({
  name: 'NuxtIcon',
  props: { name: { type: String, default: '' } },
  setup(props) {
    return () => h('i', { 'data-icon': props.name });
  },
});

const mountModal = () => mount(SettingsModal, { global: { stubs: { NuxtIcon: IconStub } } });

/** Окно уезжает в `document.body` порталом reka-ui: ищем его там, а не внутри обёртки. */
const dialogText = () => document.querySelector('[role="dialog"]')?.textContent ?? '';
const radios = () => [...document.querySelectorAll('[role="radio"]')];
const radioByLabel = label => radios().find(node => node.textContent.includes(label));
const saveButton = () =>
  [...document.querySelectorAll('button')].find(node => node.textContent.includes('Сохранить'));

const open = async () => {
  openModal('settings');
  await nextTick();
};

/** Закрыть окно без «Сохранить»: правки должны пропасть, а настройки — остаться прежними. */
const closeWithoutSave = async () => {
  closeModal('settings');
  await nextTick();
  // reka-ui снимает портал по кадру: без него окно в happy-dom остаётся в разметке
  await new Promise(resolve => requestAnimationFrame(() => resolve()));
  await nextTick();
};

beforeEach(() => {
  closeAllModals();
  useSettings().reset();
  document.body.innerHTML = '';
});

describe('окно настроек: скорость анимации', () => {
  it('открывается по имени и показывает три скорости', async () => {
    const wrapper = mountModal();
    expect(dialogText()).toBe('');

    await open();

    expect(dialogText()).toContain('Настройки');
    expect(dialogText()).toContain('Скорость анимации');
    expect(radios().map(node => node.textContent.trim())).toEqual([
      'Медленно',
      'Средне',
      'Быстро',
    ]);
    expect(saveButton()?.textContent).toContain('Сохранить');

    wrapper.unmount();
  });

  it('выбор копится в черновике, а применяется по «Сохранить»', async () => {
    const wrapper = mountModal();
    await open();

    radioByLabel('Быстро').click();
    await nextTick();

    // до кнопки настройка не тронута — только черновик окна
    expect(useSettings().animation.value).toBe('medium');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).animation).toBe('medium');
    expect(radioByLabel('Быстро').getAttribute('aria-checked')).toBe('true');

    saveButton().click();
    await nextTick();

    expect(useSettings().animation.value).toBe('fast');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).animation).toBe('fast');

    wrapper.unmount();
  });

  it('«Сохранить» применяет и закрывает окно', async () => {
    const wrapper = mountModal();
    await open();

    radioByLabel('Быстро').click();
    await nextTick();

    saveButton().click();
    await nextTick();
    await new Promise(resolve => requestAnimationFrame(() => resolve()));
    await nextTick();

    expect(isModalOpen('settings')).toBe(false);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(useSettings().animation.value).toBe('fast');

    wrapper.unmount();
  });

  it('закрыли без «Сохранить» — настройка прежняя, при открытии черновик сброшен', async () => {
    const wrapper = mountModal();
    await open();

    radioByLabel('Быстро').click();
    await nextTick();
    await closeWithoutSave();

    expect(useSettings().animation.value).toBe('medium');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).animation).toBe('medium');

    await open();
    expect(radioByLabel('Средне').getAttribute('aria-checked')).toBe('true');

    wrapper.unmount();
  });
});

describe('окно настроек: подсказка о землях', () => {
  const landSwitch = () => document.querySelector('[role="switch"]');

  it('показывает переключатель выключенным', async () => {
    const wrapper = mountModal();
    await open();

    expect(dialogText()).toContain('Названия земель при наведении');
    expect(landSwitch().getAttribute('aria-checked')).toBe('false');
    expect(useSettings().landHints.value).toBe(false);

    wrapper.unmount();
  });

  it('включение копится в черновике и пишется по «Сохранить»', async () => {
    const wrapper = mountModal();
    await open();

    landSwitch().click();
    await nextTick();
    expect(landSwitch().getAttribute('aria-checked')).toBe('true');
    expect(useSettings().landHints.value).toBe(false);

    saveButton().click();
    await nextTick();
    expect(useSettings().landHints.value).toBe(true);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).landHints).toBe(true);

    wrapper.unmount();
  });

  it('закрыли без «Сохранить» — подсказка не включилась', async () => {
    const wrapper = mountModal();
    await open();

    landSwitch().click();
    await nextTick();
    await closeWithoutSave();
    expect(useSettings().landHints.value).toBe(false);

    await open();
    expect(landSwitch().getAttribute('aria-checked')).toBe('false');

    wrapper.unmount();
  });
});

describe('окно настроек: фон стола', () => {
  const tiles = () => [...document.querySelectorAll('[data-background-tile]')];

  it('показывает плитку на каждый фон из контента, подпись — под миниатюркой', async () => {
    const wrapper = mountModal();
    await open();

    // подписи и порядок — из контента, а не из теста: имя фона правит владелец
    const content = Object.values(backgrounds);
    expect(dialogText()).toContain('Фон стола');
    expect(tiles().map(node => node.dataset.backgroundId)).toEqual(content.map(entry => entry.id));
    expect(tiles().map(node => node.textContent.trim())).toEqual(content.map(entry => entry.title));
    // плитка — тот же кадр, что и на экране: отдельной миниатюрки нет
    expect(tiles()[0].querySelector('img')?.getAttribute('src')).toBe(
      '/api/content/backgrounds/images/screen-dark.webp',
    );
    // выбора ещё нет — отмечен фон по умолчанию из контента
    expect(tiles()[0].getAttribute('aria-pressed')).toBe('true');
    expect(tiles()[1].getAttribute('aria-pressed')).toBe('false');

    wrapper.unmount();
  });

  it('выбор плитки копится в черновике и применяется по «Сохранить»', async () => {
    const wrapper = mountModal();
    await open();

    tiles()[1].click();
    await nextTick();
    expect(tiles()[1].getAttribute('aria-pressed')).toBe('true');
    expect(tiles()[0].getAttribute('aria-pressed')).toBe('false');
    expect(useSettings().settings.value.background).toBeNull();

    saveButton().click();
    await nextTick();
    expect(useSettings().settings.value.background).toBe('light');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).background).toBe('light');

    wrapper.unmount();
  });

  it('закрыли без «Сохранить» — фон прежний, при открытии отмечен сохранённый', async () => {
    const wrapper = mountModal();
    await open();

    tiles()[1].click();
    await nextTick();
    await closeWithoutSave();

    expect(useSettings().settings.value.background).toBeNull();

    await open();
    expect(tiles()[0].getAttribute('aria-pressed')).toBe('true');
    expect(tiles()[1].getAttribute('aria-pressed')).toBe('false');

    wrapper.unmount();
  });
});
