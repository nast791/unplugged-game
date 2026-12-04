// Явный импорт, а не автоимпорт: файл добавлен в уже работающий dev-сервер, и впрыск автоимпортов
// в такой файл может не приехать до перезапуска (в сборке всё в порядке). `#imports` — тот же словарь.
import { useQuery } from '#imports';
import { API } from './_map.js';

const TERRAINS = API.terrains;

const paletteOptions = () => ({
  queryKey: [...TERRAINS.key],
  queryFn: () => $fetch(TERRAINS.route),
  staleTime: Infinity,
  gcTime: Infinity,
});

export const useTerrainsQuery = () => useQuery(paletteOptions());

/**
 * Палитра земель с сервера: имя, заливка и плитка (`{ [id]: { id, name, color, tile } }`).
 * Земли приходят главами, поэтому клиент их не хранит — только просит у контента и кэширует навсегда.
 * Пока ответа нет или земли нет в контенте, клетка залита цветом линий-соединителей
 * (`defaultCellColor`), а подпись — «Неизвестная земля»: движок о землях не знает, спорить ему нечем.
 */
export const useTerrains = () => {
  const palette = useTerrainsQuery();
  const entryOf = id => palette.data.value?.[String(id ?? '')] ?? null;

  return {
    palette,
    /** Заливка клетки; `null` — палитры ещё нет, доска берёт цвет линий-соединителей. */
    colorOf: id => entryOf(id)?.color ?? null,
    nameOf: id => entryOf(id)?.name ?? 'Неизвестная земля',
    /** Плитка: `{ url, pixels, fit?, diameter? }` или `null`, если картинки ещё нет. */
    tileOf: id => entryOf(id)?.tile ?? null,
  };
};
