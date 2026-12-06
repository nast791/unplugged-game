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
import { statusArtFiles } from '../../../../content/statuses/index.js';

const TYPES = {
  '.webp': 'image/webp',
  '.png': 'image/png',
};

/**
 * Картинка плашки статуса из контента: имя файла объявляет палитра (`art`), запрос не превращается
 * в путь на диске. Кэш — `ETag` и перепроверка на каждый запрос: заменённая картинка подъезжает
 * без версии в адресе.
 */
export default defineEventHandler(async event => {
  const file = String(getRouterParam(event, 'file') ?? '').trim();

  if (!statusArtFiles().has(file)) {
    throw createError({ statusCode: 404, statusMessage: `у статусов нет картинки "${file}"` });
  }

  const extension = file.slice(file.lastIndexOf('.')).toLowerCase();
  const type = TYPES[extension];
  if (!type) {
    throw createError({ statusCode: 415, statusMessage: `неизвестный формат "${extension}"` });
  }

  const candidates = [
    new URL(`../../../../content/statuses/images/${file}`, import.meta.url),
    new URL(`server/content/statuses/images/${file}`, pathToFileURL(`${process.cwd()}/`)),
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
    throw createError({ statusCode: 404, statusMessage: `файл картинки не найден: ${file}` });
  }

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
