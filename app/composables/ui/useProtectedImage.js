import { onBeforeUnmount, ref, toValue, watch } from 'vue';

/** Вписывает источник в кадр по `object-fit`: `contain` не режет, `cover` заполняет с обрезкой. */
export const protectedImageRect = ({
  sourceWidth,
  sourceHeight,
  targetWidth,
  targetHeight,
  fit = 'cover',
} = {}) => {
  const width = Number(sourceWidth);
  const height = Number(sourceHeight);
  const target = Number(targetWidth);
  const targetHeightValue = Number(targetHeight);
  if (
    ![width, height, target, targetHeightValue].every(value => Number.isFinite(value)) ||
    width <= 0 ||
    height <= 0 ||
    target <= 0 ||
    targetHeightValue <= 0
  ) {
    return null;
  }
  const scale =
    fit === 'contain'
      ? Math.min(target / width, targetHeightValue / height)
      : Math.max(target / width, targetHeightValue / height);
  const renderedWidth = width * scale;
  const renderedHeight = height * scale;
  return {
    x: (target - renderedWidth) / 2,
    y: (targetHeightValue - renderedHeight) / 2,
    width: renderedWidth,
    height: renderedHeight,
  };
};

/** Байты арта приходят через fetch: в разметке нет ни `<img>`, ни прямой ссылки на файл. */
export const loadProtectedImage = async src => {
  const response = await fetch(src, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Изображение не загружено: ${src}`);
  return createImageBitmap(await response.blob());
};

/**
 * Загружает арт и рисует его в canvas. `source` и `fit` — ref или getter, поэтому компонент может
 * переключать защищённый режим и подгонку без пересоздания холста.
 */
export const useProtectedImage = ({ source, fit = () => 'cover' } = {}) => {
  const canvas = ref(null);
  let bitmap = null;
  let observer = null;
  let disposed = false;
  let run = 0;

  const redraw = () => {
    const element = canvas.value;
    if (!element || disposed) return;
    const width = element.clientWidth;
    const height = element.clientHeight;
    if (!width || !height) return;
    const context = element.getContext('2d');
    if (!context) return;
    const ratio = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.round(width * ratio));
    const pixelHeight = Math.max(1, Math.round(height * ratio));
    if (element.width !== pixelWidth || element.height !== pixelHeight) {
      element.width = pixelWidth;
      element.height = pixelHeight;
    }
    context.clearRect(0, 0, pixelWidth, pixelHeight);
    if (!bitmap) return;
    const rect = protectedImageRect({
      sourceWidth: bitmap.width,
      sourceHeight: bitmap.height,
      targetWidth: pixelWidth,
      targetHeight: pixelHeight,
      fit: toValue(fit),
    });
    if (rect) context.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height);
  };

  const load = async src => {
    const current = ++run;
    if (bitmap) {
      bitmap.close?.();
      bitmap = null;
    }
    redraw();
    if (!src || typeof window === 'undefined') return;
    let next = null;
    try {
      next = await loadProtectedImage(src);
    } catch {
      return;
    }
    if (disposed || current !== run) {
      next?.close?.();
      return;
    }
    bitmap = next;
    redraw();
  };

  watch(() => toValue(source), src => void load(src), { immediate: true });
  watch(() => toValue(fit), () => redraw());

  watch(
    canvas,
    (element, previous) => {
      if (previous) observer?.unobserve(previous);
      if (!element || typeof ResizeObserver === 'undefined') return;
      observer ??= new ResizeObserver(() => redraw());
      observer.observe(element);
    },
    { immediate: true, flush: 'post' },
  );

  onBeforeUnmount(() => {
    disposed = true;
    run += 1;
    observer?.disconnect();
    if (bitmap) {
      bitmap.close?.();
      bitmap = null;
    }
  });

  return { canvas, redraw };
};
