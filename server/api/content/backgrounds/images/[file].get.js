import { readFile, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import {
  createError,
  defineEventHandler,
  getHeader,
  getRouterParam,
  setHeader,
  setResponseStatus,
} from 'h3';
import { backgroundFiles } from '../../../../content/backgrounds/index.js';

const TYPES = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

/**
 * Кадр фона из контента: `/api/content/backgrounds/images/screen-light.webp` (и миниатюрка
 * `screen-light.thumb.webp`). Файлы лежат в `server/content/backgrounds/images/`, имена объявляет
 * `backgrounds` — запрос не превращается в путь на диске. Кэш — `ETag` по времени файла и размеру плюс
 * перепроверка на каждый запрос: заменённый фон подъехал без версии в адресе, а неизменённый отдаётся
 * `304`. `max-age` здесь был бы ловушкой: фон меняют, а адрес у него один.
 */
export default defineEventHandler(async event => {
  const file = String(getRouterParam(event, 'file') ?? '').trim();

  if (!backgroundFiles().has(file)) {
    throw createError({ statusCode: 404, statusMessage: `у фонов нет кадра "${file}"` });
  }

  const extension = file.slice(file.lastIndexOf('.')).toLowerCase();
  const type = TYPES[extension];
  if (!type) {
    throw createError({
      statusCode: 415,
      statusMessage: `неизвестный формат фона "${extension}"`,
    });
  }

  // Сначала рядом с исходником маршрута (dev), потом от корня проекта: собранный сервер кладёт файл
  // маршрута в другой каталог, и первый путь там не сходится.
  const candidates = [
    new URL(`../../../../content/backgrounds/images/${file}`, import.meta.url),
    new URL(`server/content/backgrounds/images/${file}`, pathToFileURL(`${process.cwd()}/`)),
  ];
  let payload = null;
  let modified = 0;
  for (const candidate of candidates) {
    try {
      payload = await readFile(candidate);
      modified = (await stat(candidate)).mtimeMs;
      break;
    } catch {
      payload = null;
    }
  }
  if (!payload) {
    throw createError({ statusCode: 404, statusMessage: `файл фона не найден: ${file}` });
  }

  // Версия файла в заголовке: пока фон не меняли, браузер получает `304` вместо картинки,
  // а после замены файла `ETag` другой — и приходит новый кадр, хотя адрес тот же
  const etag = `"${Math.round(modified)}-${payload.length}"`;
  setHeader(event, 'Content-Type', type);
  setHeader(event, 'ETag', etag);
  setHeader(event, 'Cache-Control', 'no-cache');
  const known = getHeader(event, 'if-none-match');
  if (known && known.split(',').some(value => value.trim() === etag)) {
    setResponseStatus(event, 304);
    return null;
  }
  return payload;
});
