import { appendFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Запись **реальных партий** для обучения оценки: локальные партии с человеком — «против компьютера»,
 * FFA на 2–4 места (в том числе all-human) и команда 2×2.
 * Партия идёт в клиенте-хосте, сервер получает каждое следующее состояние (`/api/party/state`); здесь
 * копится стартовое состояние и последовательность действий, а в конце партии они уходят одной строкой
 * в `.data/real-games/games.jsonl`. По этой строке `bot/learn/real-games.js` проигрывает партию заново
 * и делает те же позиции, что самоигра (`featuresOf`, `outsideWorth`, подпись по победителю).
 *
 * Зачем файл, а не только память: `party.js` держит состояния процесса и после перезапуска их теряет;
 * на диск пишем только завершённые партии. Запись не должна ломать ход — любые ошибки файловой системы
 * глушатся с `console.warn`, а показанная игроку партия решается как раньше.
 *
 * Что не пишем: имена игроков (это персональные данные; механике они не нужны) и партии без
 * человеческого места (все места — компьютер). Формат сохраняется в записи и проверяется при чтении;
 * в команде метка позиции считается по победе стороны (`bot/learn/real-games.js`).
 *
 * Путь по умолчанию — `.data/real-games`; для тестов и другого профиля переопределяется `REAL_GAMES_DIR`
 * или аргументом `dir` у `startRealGame` (тогда `recordRealAction` пишет туда же, куда начиналась запись).
 */
const active = new Map();
const VERSION = 1;
const RECORDED_FORMATS = new Set(['ffa', 'teams_2v2']);

const defaultDir = () => process.env.REAL_GAMES_DIR || resolve(process.cwd(), '.data/real-games');

const controlsOf = state => (state.players ?? []).map(player => String(player.control ?? 'human'));

const qualifies = state => {
  if (!RECORDED_FORMATS.has(String(state?.settings?.format ?? ''))) return false;
  return controlsOf(state).some(control => control !== 'ai');
};

const withoutNames = state => {
  const copy = structuredClone(state);
  for (const player of copy.players ?? []) player.name = '';
  for (const slot of copy.settings?.heroes ?? []) slot.name = '';
  // журнал нужен только живой партии: в обучении движок не должен копить события умений
  delete copy.journal;
  delete copy.skillEvents;
  return copy;
};

const writeRecord = (dir, record) => {
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, 'games.jsonl'), `${JSON.stringify(record)}\n`, 'utf8');
};

/**
 * Начать запись партии. Возвращает id записи/партии или `null`, если партия не та (нет человеческого
 * места или формат не поддерживается). Стартовое состояние — то же, что получил клиент-хост: без
 * `settings.seed`, но со всеми зонами и порядком колод, поэтому по действиям партия проигрывается один
 * в один.
 */
export const startRealGame = (state, { dir = defaultDir() } = {}) => {
  try {
    if (!qualifies(state)) return null;
    const id = state?.id == null ? '' : String(state.id);
    if (!id) return null;
    active.set(id, {
      version: VERSION,
      gameId: id,
      savedAt: new Date().toISOString(),
      mode: String(state.settings?.mode ?? ''),
      format: String(state.settings?.format ?? ''),
      heroes: (state.settings?.heroes ?? []).map(slot => ({
        heroId: String(slot.heroId ?? ''),
        control: String(slot.control ?? ''),
      })),
      initial: withoutNames(state),
      actions: [],
      dir,
    });
    return id;
  } catch (error) {
    console.warn('[real-games] старт записи не удался:', error instanceof Error ? error.message : error);
    return null;
  }
};

/**
 * Записать очередное действие. Действие приходит в теле `/api/party/state` вместе с состоянием после
 * него; без действия восстановить ход нельзя, поэтому такая партия снимается с записи целиком, а не
 * пишется с дырами. Завершённая партия (`gameEnd` или есть победитель) сбрасывается на диск.
 */
export const recordRealAction = (gameId, action, state) => {
  const id = String(gameId ?? '');
  const trace = active.get(id);
  if (trace == null) return false;
  try {
    if (action == null) {
      active.delete(id);
      return false;
    }
    trace.actions.push(structuredClone(action));
    if (state?.hook === 'gameEnd' || state?.winner != null) {
      const { dir, ...record } = trace;
      writeRecord(dir, {
        ...record,
        winner: state.winner == null ? null : String(state.winner),
        savedAt: new Date().toISOString(),
        steps: trace.actions.length,
      });
      active.delete(id);
    }
    return true;
  } catch (error) {
    active.delete(id);
    console.warn('[real-games] запись хода не удалась:', error instanceof Error ? error.message : error);
    return false;
  }
};

/** Сколько партий сейчас в памяти (для диагностики; не влияет на состояние игры). */
export const recordingCount = () => active.size;
