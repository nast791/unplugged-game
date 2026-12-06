// Явный импорт, а не автоимпорт: файл добавлен в уже работающий dev-сервер, и впрыск автоимпортов
// в такой файл может не приехать до перезапуска (в сборке всё в порядке). `#imports` — тот же словарь.
import { useQuery } from '#imports';
import { API } from './_map.js';

const STATUSES = API.statuses;

const paletteOptions = () => ({
  queryKey: [...STATUSES.key],
  queryFn: () => $fetch(STATUSES.route),
  staleTime: Infinity,
  gcTime: Infinity,
});

export const useStatusesQuery = () => useQuery(paletteOptions());

/** Вид статусов с сервера: `{ [id]: { id, title, text, art, color } }`. */
export const useStatuses = () => {
  const palette = useStatusesQuery();
  const entryOf = id => palette.data.value?.[String(id)] ?? null;

  return {
    palette,
    statusOf: id => entryOf(id),
  };
};
