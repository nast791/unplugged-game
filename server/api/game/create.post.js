import { createError, defineEventHandler, readBody } from 'h3';
import { createGameResponse } from '../../create.js';
import { startRealGame } from '../../real-games.js';

/**
 * POST /api/game/create — HTTP-адаптер сборки партии: тело запроса и коды ошибок.
 * Сама сборка — в `server/create.js` (домен без Nitro, им пользуются тесты и бот). Запись реальной
 * партии для обучения живёт здесь, а не в `createGame`: игра из теста или бота — не партия игрока.
 */
export default defineEventHandler(async event => {
  const body = (await readBody(event)) ?? {};
  try {
    const result = createGameResponse(body);
    startRealGame(result.host);
    return result;
  } catch (e) {
    throw createError({
      statusCode: e?.statusCode ?? 500,
      message: e instanceof Error ? e.message : 'create failed',
    });
  }
});
