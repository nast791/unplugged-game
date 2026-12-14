/**
 * **Дескриптор решения** (§96.2): что бот собирается сделать, с точностью до стратегии, а не до клика.
 *
 * `cell` (шаг) и `card:attack` (§91.2) — слишком грубые классы: «шаг сближения» и «шаг отхода» в одном
 * классе, «удар по герою» и «удар по гарпии» — тоже. Дескриптор различает:
 *
 * - вид действия: `cell` (шаг), `card:<роль>` (карта: атака/защита/гибрид/свойство), `deck` (добор),
 *   `target:<роль>` (выбор цели/бойца), `pass` (пас);
 * - для шага — намерение: `closer` (до ближайшего врага ближе), `away` (дальше), `hold` (та же
 *   дистанция);
 * - для цели — роль: `hero`, `key` (важный помощник пака — Амат, вороны, Тото), `body` (простое тело).
 *
 * Два решения «разные по стратегии», если различается дескриптор: «ударить тело вместо героя» —
 * `target:body` против `target:hero`; «отойти вместо сближения» — `cell:away` против `cell:closer`.
 * Конкретная клетка или карта того же дескриптора стратегией не считается.
 */
import { assistantImportance, cardById } from '../play/pool.js';
import { distanceBetween } from '../play/actionFeatures.js';

const BODY_KEY = 0.5;

const fighterOf = (state, fighterId) =>
  (state?.players ?? [])
    .flatMap(player => player.fighters ?? [])
    .find(fighter => String(fighter.id) === String(fighterId)) ?? null;

const nearestEnemyDistance = (state, fighterId) => {
  const fighter = fighterOf(state, fighterId);
  if (fighter?.currentPosition == null) return Infinity;
  const owner = (state?.players ?? []).find(player =>
    (player.fighters ?? []).some(entry => String(entry.id) === String(fighterId)),
  );
  let best = Infinity;
  for (const player of state?.players ?? []) {
    if (player === owner) continue;
    for (const enemy of player.fighters ?? []) {
      if (enemy?.currentPosition == null) continue;
      const distance = distanceBetween(state, fighter.currentPosition, enemy.currentPosition);
      if (distance < best) best = distance;
    }
  }
  return best;
};

const enemyDistanceFrom = (state, fighterId, cellId) => {
  if (cellId == null) return Infinity;
  const owner = (state?.players ?? []).find(player =>
    (player.fighters ?? []).some(entry => String(entry.id) === String(fighterId)),
  );
  let best = Infinity;
  for (const player of state?.players ?? []) {
    if (player === owner) continue;
    for (const enemy of player.fighters ?? []) {
      if (enemy?.currentPosition == null) continue;
      const distance = distanceBetween(state, cellId, enemy.currentPosition);
      if (distance < best) best = distance;
    }
  }
  return best;
};

/** Роль цели: герой, важный помощник пака или простое тело. */
const targetRole = (state, fighterId) => {
  const target = fighterOf(state, fighterId);
  if (target == null) return 'unknown';
  if (String(target.type) === 'hero') return 'hero';
  const owner = (state?.players ?? []).find(player =>
    (player.fighters ?? []).some(fighter => String(fighter.id) === String(fighterId)),
  );
  return assistantImportance(String(owner?.heroId ?? ''), target.group) >= BODY_KEY ? 'key' : 'body';
};

/**
 * `after` — состояние после действия (нужно только шагу, чтобы понять намерение). Без него шаг
 * классифицируется как `cell:step`.
 */
export const descriptorOf = (state, action, after = null) => {
  const type = String(action?.type ?? '');
  if (type === 'UI_OK') return 'pass';
  if (type !== 'PICK') return String(type || 'unknown').toLowerCase();

  const kind = String(action?.kind ?? '');
  if (kind === 'card') {
    // `id` в клике может быть копией (`anubis_01_1`) или самой картой (`anubis_01`): реестр знает id без
    // хвоста копии, но сам id карты тоже кончается на `_01`, поэтому сначала пробуем как есть
    const raw = String(action?.id ?? '');
    if (raw === 'deck') return 'deck';
    const card = cardById(raw) ?? cardById(raw.replace(/_\d+$/, ''));
    return `card:${String(card?.type ?? 'unknown')}`;
  }
  if (kind === 'fighter') return `target:${targetRole(state, action?.id)}`;
  if (kind === 'cell') {
    // намерение шага — по клетке назначения и позиции бойца, без состояния после: это дешевле и не
    // зависит от того, принял ли движок конкретный вариант
    const fighter = fighterOf(state, action?.fighterId);
    if (fighter?.currentPosition == null) return 'cell:step';
    const was = nearestEnemyDistance(state, action?.fighterId);
    const now = enemyDistanceFrom(state, action?.fighterId, action?.id);
    if (!Number.isFinite(was) || !Number.isFinite(now)) return 'cell:step';
    return now < was ? 'cell:closer' : now > was ? 'cell:away' : 'cell:hold';
  }
  return kind || 'unknown';
};

export default descriptorOf;
