// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../support/vue-globals.js';

vi.mock('~/composables/ui/useUI', () => import('../../../support/use-ui-mock.js'));

const { image, head } = vi.hoisted(() => {
  const mockImage = vi.fn(src => `/img${src}`);
  mockImage.getSizes = vi.fn((src, options) => ({
    srcset: `${src}?w=${options.modifiers.width}&d=${options.densities}`,
  }));
  return { image: mockImage, head: { callback: null } };
});

mockNuxtImport('useAppConfig', () => () => ({
  ui: { screens: { sm: '640px', md: '768px', lg: '1024px' } },
}));
mockNuxtImport('useImage', () => () => image);
mockNuxtImport('useHead', () => callback => {
  head.callback = callback;
});

const { default: APicture } = await import('~/components/atoms/APicture.vue');

beforeEach(() => {
  image.mockClear();
  image.getSizes.mockClear();
  head.callback = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('APicture', () => {
  it('по умолчанию грузит лениво и отдаёт размеры и alt', () => {
    const wrapper = mount(APicture, {
      props: { src: '/photo.webp', alt: 'Фото', width: 120, height: 80 },
    });
    const img = wrapper.find('img');

    expect(img.attributes('src')).toBe('/img/photo.webp');
    expect(img.attributes('alt')).toBe('Фото');
    expect(img.attributes('width')).toBe('120');
    expect(img.attributes('height')).toBe('80');
    expect(img.attributes('loading')).toBe('lazy');
    expect(img.attributes('decoding')).toBe('async');
  });

  it('preload делает загрузку срочной и добавляет ссылки preload по брейкпоинтам', () => {
    const wrapper = mount(APicture, {
      props: { src: '/photo.webp', preload: true },
      attrs: { 'lg:src': '/photo-large.webp' },
    });
    const img = wrapper.find('img');

    expect(img.attributes('loading')).toBe('eager');
    expect(img.attributes('decoding')).toBe('sync');
    expect(img.attributes('fetchpriority')).toBe('high');

    const link = head.callback().link;
    expect(link.map(entry => entry.media)).toEqual([
      '(min-width: 1024px)',
      '(max-width: 1023.98px)',
    ]);
    expect(link.map(entry => entry.href)).toEqual([
      '/img/photo-large.webp',
      '/img/photo.webp',
    ]);
  });

  it('art-direction сортирует источники по убыванию и не тащит их на picture', () => {
    const wrapper = mount(APicture, {
      props: { src: '/photo.webp' },
      attrs: { 'sm:src': '/photo-small.webp', 'lg:src': '/photo-large.webp' },
    });
    const sources = wrapper.findAll('source');

    expect(sources.map(source => source.attributes('media'))).toEqual([
      '(min-width: 1024px)',
      '(min-width: 640px)',
    ]);
    expect(wrapper.find('picture').attributes('lg:src')).toBeUndefined();
  });

  it('provider, width и densities уходят в провайдер картинок', () => {
    const wrapper = mount(APicture, {
      props: {
        src: '/photo.webp',
        provider: 'none',
        modifiers: { width: 300 },
        densities: [1, 2, 3],
      },
    });
    expect(image).toHaveBeenCalledWith('/photo.webp', { width: 300 }, { provider: 'none' });
    expect(image.getSizes).toHaveBeenCalledWith('/photo.webp', {
      modifiers: { width: 300 },
      densities: '1 2 3',
      provider: 'none',
    });
    expect(wrapper.find('img').attributes('srcset')).toContain('w=300');
  });

  it('protected рисует арт в canvas без img и не ставит preload', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const wrapper = mount(APicture, {
      props: { src: '/photo.webp', alt: 'Фото', protected: true, preload: true },
    });

    expect(wrapper.find('img').exists()).toBe(false);
    const canvas = wrapper.find('canvas');
    expect(canvas.exists()).toBe(true);
    expect(canvas.attributes('role')).toBe('img');
    expect(canvas.attributes('aria-label')).toBe('Фото');
    expect(head.callback().link).toEqual([]);
  });
});
