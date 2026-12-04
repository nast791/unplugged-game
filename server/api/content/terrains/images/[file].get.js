import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createError, defineEventHandler, getRouterParam, setHeader } from 'h3';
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
 * не превращается в путь на диске. Кэш — как у артов героев: короткий, с перепроверкой, чтобы
 * заменённая плитка подъехала без версии в адресе.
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
  for (const candidate of candidates) {
    try {
      payload = await readFile(candidate);
      break;
    } catch {
      payload = null;
    }
  }
  if (!payload) {
    throw createError({ statusCode: 404, statusMessage: `файл плитки не найден: ${file}` });
  }

  setHeader(event, 'Content-Type', type);
  setHeader(event, 'Cache-Control', 'public, max-age=300, must-revalidate');
  return payload;
});
