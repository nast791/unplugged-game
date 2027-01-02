import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  loadProtectedImage,
  protectedImageRect,
} from '~/composables/ui/useProtectedImage.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('защищённая картинка', () => {
  it('contain вписывает источник в кадр, cover заполняет его с обрезкой', () => {
    expect(
      protectedImageRect({
        sourceWidth: 200,
        sourceHeight: 100,
        targetWidth: 100,
        targetHeight: 100,
        fit: 'contain',
      }),
    ).toEqual({ x: 0, y: 25, width: 100, height: 50 });
    expect(
      protectedImageRect({
        sourceWidth: 200,
        sourceHeight: 100,
        targetWidth: 100,
        targetHeight: 100,
        fit: 'cover',
      }),
    ).toEqual({ x: -50, y: 0, width: 200, height: 100 });
  });

  it('без размеров кадра ничего не рисует', () => {
    expect(
      protectedImageRect({
        sourceWidth: 0,
        sourceHeight: 100,
        targetWidth: 100,
        targetHeight: 100,
      }),
    ).toBeNull();
  });

  it('груз берёт байты через fetch и декодирует их в ImageBitmap', async () => {
    const blob = new Blob();
    const bitmap = { width: 20, height: 10 };
    const fetchMock = vi.fn(async () => ({ ok: true, blob: async () => blob }));
    const createImageBitmapMock = vi.fn(async () => bitmap);
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('createImageBitmap', createImageBitmapMock);

    const result = await loadProtectedImage('/api/content/art.webp');

    expect(fetchMock).toHaveBeenCalledWith('/api/content/art.webp', {
      credentials: 'same-origin',
    });
    expect(createImageBitmapMock).toHaveBeenCalledWith(blob);
    expect(result).toBe(bitmap);
  });

  it('ошибка ответа не пропускает битые байты в декодер', async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 404 }));
    const createImageBitmapMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('createImageBitmap', createImageBitmapMock);

    await expect(loadProtectedImage('/missing.webp')).rejects.toThrow();
    expect(createImageBitmapMock).not.toHaveBeenCalled();
  });
});
