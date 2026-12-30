import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { CanvasTexture, SRGBColorSpace, TextureLoader } from 'three';

const nameOf = token => String(token?.fighter?.name || token?.fighter?.id || '?');
const initialOf = name => name.trim().slice(0, 1).toUpperCase() || '?';

const canvasTexture = (draw, { anisotropy = 0 } = {}) => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return null;
  draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  if (anisotropy) texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
};

const cached = (cache, key, create) => {
  if (cache.has(key)) return cache.get(key);
  const value = create();
  cache.set(key, value);
  return value;
};

export const useBoardTextures = ({ terrainUrls, statusUrls, tokens, portraitUrlOf }) => {
  const loader = new TextureLoader();
  const images = new Map();
  const revision = ref(0);

  const portraitUrl = token => {
    const url = portraitUrlOf?.(token) || token?.fighter?.image;
    return url ? String(url) : '';
  };

  const urls = computed(() => [
    ...new Set([
      ...(terrainUrls?.value ?? []),
      ...(statusUrls?.value ?? []),
      ...(tokens?.value ?? []).map(item => portraitUrl(item.token)).filter(Boolean),
    ]),
  ]);

  const load = url => {
    if (!url || images.has(url)) return;
    images.set(url, null);
    loader.load(
      url,
      texture => {
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = 16; // На наклонной клетке без анизотропии фактура мылится.
        images.set(url, texture);
        revision.value += 1;
      },
      undefined,
      () => {
        images.set(url, false);
        revision.value += 1;
      },
    );
  };

  watch(
    () => urls.value.join('|'),
    () => {
      for (const url of urls.value) load(url);
    },
    { immediate: true },
  );

  const imageOf = url => {
    revision.value; // перерисовать после загрузки
    return url ? images.get(url) || null : null;
  };

  const portraits = new Map();
  const portraitTextureOf = token => {
    const image = imageOf(portraitUrl(token));
    if (image) return image;
    const color = token?.heroColor || token?.color || '#1f2937';
    const letter = initialOf(nameOf(token));
    return cached(portraits, `${color}|${letter}`, () =>
      canvasTexture(context => {
        context.fillStyle = color;
        context.beginPath();
        context.arc(64, 64, 60, 0, Math.PI * 2);
        context.fill();
        context.lineWidth = 8;
        context.strokeStyle = 'rgba(15, 23, 42, 0.8)';
        context.stroke();
        context.fillStyle = '#f8fafc';
        context.font = 'bold 64px sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(letter, 64, 68);
      }),
    );
  };

  const faces = new Map();
  const markerTextureOf = text => {
    const key = String(text ?? '');
    return cached(faces, key, () =>
      canvasTexture(
        context => {
          context.fillStyle = '#000000';
          context.fillRect(0, 0, 128, 128);
          context.beginPath();
          context.arc(64, 64, 61, 0, Math.PI * 2);
          context.strokeStyle = '#ffffff';
          context.lineWidth = 4;
          context.stroke();
          context.fillStyle = '#ffffff';
          context.font = 'bold 84px sans-serif';
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillText(key, 64, 68);
        },
        { anisotropy: 16 },
      ),
    );
  };

  const numbers = new Map();
  const hpTextureOf = text => {
    const key = String(text ?? '');
    return cached(numbers, key, () =>
      canvasTexture(
        context => {
          context.clearRect(0, 0, 128, 128);
          context.font = 'bold 84px sans-serif';
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillStyle = '#ffffff';
          context.fillText(key, 64, 68);
        },
        { anisotropy: 16 },
      ),
    );
  };

  onBeforeUnmount(() => {
    for (const texture of images.values()) texture?.dispose?.();
    images.clear();
    for (const cache of [portraits, faces, numbers]) {
      for (const texture of cache.values()) texture?.dispose?.();
      cache.clear();
    }
  });

  return {
    imageTextureOf: imageOf,
    portraitTextureOf,
    markerTextureOf,
    hpTextureOf,
  };
};
