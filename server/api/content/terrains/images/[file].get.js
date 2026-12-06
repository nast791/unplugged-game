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
import { tileFiles } from '../../../../content/terrains/index.js';

const TYPES = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

/**
 * Плитка земли из контента: `/api/content/terrains/images/ice-plates.webp`.
 * Файлы лежат в `server/content/terrains/images/`, имя объявляет палитра (`tile.file`) — запрос
 * не превращается в путь на диске. Кэш — `ETag` по времени файла и размеру плюс перепроверка на
 * каждый запрос: заменённая плитка подъехала без версии в адресе, а неизменённая отдаётся `304`.
 * `max-age` здесь был бы ловушкой: плитку меняют, а адрес у неё один.
 */
export default defineEventHandler(async event => {
  const file = String(getRouterParam(event, 'file') ?? '').trim();

  if (!tileFiles().has(file)) {
    throw createError({ statusCode: 404, statusMessage: `у земель нет плитки "${file}"` });
  }

  const extension = file.slice(file.lastIndexOf('.')).toLowerCase();
  const type = TYPES[extension];
  if (!type) {
    throw createError({
      statusCode: 415,
      statusMessage: `неизвестный формат плитки "${extension}"`,
    });
  }

  // Сначала рядом с исходником маршрута (dev), потом от корня проекта: собранный сервер кладёт файл
  // маршрута в другой каталог, и первый путь там не сходится.
  const candidates = [
    new URL(`../../../../content/terrains/images/${file}`, import.meta.url),
    new URL(`server/content/terrains/images/${file}`, pathToFileURL(`${process.cwd()}/`)),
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
    throw createError({ statusCode: 404, statusMessage: `файл плитки не найден: ${file}` });
  }

  // Версия файла в заголовке: пока плитку не меняли, браузер получает `304` вместо картинки,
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
