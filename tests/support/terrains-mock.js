import { ref } from 'vue';
import { terrains } from '../../server/content/terrains/index.js';

/**
 * Палитра земель для компонентных тестов: та же форма, что собирает `buildTerrainPalette`
 * (`server/builders.js`), но без сети. Компоненты, которые монтируются без Vue Query, получают её
 * подменой модуля:
 *
 * ```js
 * vi.mock('~/composables/api/terrains.js', async () => {
 *   const { useTerrainsMock } = await import('../../support/terrains-mock.js');
 *   return { useTerrains: useTerrainsMock };
 * });
 * ```
 *
 * Палитра — настоящий контент: тест не придумывает цвета и ловит расхождение с `server/content/terrains`.
 */
export const terrainPalette = () =>
  Object.fromEntries(
    Object.entries(terrains).map(([id, terrain]) => [
      id,
      {
        id,
        name: terrain.name,
        color: terrain.color,
        tile: {
          url: `/api/content/terrains/images/${terrain.tile.file}`,
          pixels: terrain.tile.pixels,
          ...(terrain.tile.fit ? { fit: terrain.tile.fit } : {}),
          ...(terrain.tile.diameter ? { diameter: terrain.tile.diameter } : {}),
        },
      },
    ]),
  );

export const useTerrainsMock = () => {
  const data = ref(terrainPalette());
  const entryOf = id => data.value[String(id ?? '')] ?? null;
  return {
    palette: { data },
    colorOf: id => entryOf(id)?.color ?? null,
    nameOf: id => entryOf(id)?.name ?? 'Неизвестная земля',
    tileOf: id => entryOf(id)?.tile ?? null,
  };
};

export default useTerrainsMock;
