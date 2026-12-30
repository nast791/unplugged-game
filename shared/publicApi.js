/**
 * Публичный API движка — единственная дверь для клиента, сервера, бота и тестов.
 * `shared/core.js` — внутренности (реестр хуков, фазы, действия, форк состояния), сюда его
 * поверхность вынесена целиком, чтобы по имени файла читался слой: отсюда ходят снаружи.
 *
 * Проверки контракта живут только здесь: `runAction` требует `action.type` и отказанную партию.
 * Остальное ре-экспортируется как есть: обёртка над `runLifecycle` ничего не проверяла, а отказ
 * при `hook === 'gameEnd'` сломал бы перезагрузку страницы на экране итогов — `useGameView.bootstrap`
 * гонит lifecycle на сохранённой партии, а она может быть уже закончена.
 */
import { runAction as runCoreAction } from '#shared/core.js';

export { runFact, runFacts, runLifecycle, runPhase, runUi } from '#shared/core.js';

/**
 * Закрытие окна последнего боя — не ход: партия уже завершена, а итог битвы всё ещё может ждать
 * закрытия (`awaitingBattleClose`). Без этого финальный экран после победного боя не открывался.
 */
const GAME_END_ALLOWED = new Set(['UI_CLOSE_BATTLE']);

export const runAction = (state, action) => {
  if (!action?.type) throw new Error('action.type обязателен');
  if (state.hook === 'gameEnd' && !GAME_END_ALLOWED.has(action.type)) {
    throw new Error('партия завершена');
  }
  return runCoreAction(state, action);
};
