import { createError, defineEventHandler, readBody } from 'h3';
import { touch } from '../../party.js';

/**
 * POST /api/party/touch — «вкладка открыта»: экран партии говорит это серверу, пока он не закрыт.
 * Партия с свежей отметкой не вытесняется лимитом памяти (`LIMITS.partiesOpen`, `server/party.js`).
 * Ответ на закрытую вкладку не нужен: 404 здесь — нормальный сигнал «сервер партию уже не помнит».
 */
export default defineEventHandler(async event => {
  const body = (await readBody(event)) ?? {};
  if (!body.gameId) {
    throw createError({ statusCode: 400, message: 'нужен gameId' });
  }
  if (!touch(body.gameId)) {
    throw createError({ statusCode: 404, message: 'партия не найдена' });
  }
  return { ok: true };
});
