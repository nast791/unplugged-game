/**
 * Признаки состояния для генов (M4). Считаются один раз на решение и кладутся в `situation`: пока их
 * никто не читает, это нулевой дифф, а `spacing`, `zoneKeep`, `reserve*` и `setup*` получают на что
 * опереться, а не пересчитывают геометрию у себя.
 *
 * Всё, что здесь есть, — **открытая информация**: размер чужой руки, земля под героем, кто из своих под
 * ударом, сколько у врага выходов из моей области. Содержимое чужой руки сюда не попадает.
 */
import { areaCellIds } from '#shared/helpers/mapGenerator.js';
import { exposureValue, playerOf } from './actionFeatures.js';

const ownFighters = (state, playerId) =>
  (playerOf(state, playerId)?.fighters ?? []).filter(fighter => fighter.currentPosition != null);

const enemyFighters = (state, playerId) =>
  (state.players ?? [])
    .filter(player => String(player.id) !== String(playerId))
    .flatMap(player => player.fighters ?? [])
    .filter(fighter => fighter.currentPosition != null && (Number(fighter.currentHp) || 0) > 0);

/** Размер чужой руки: он открыт (карты в руке видны сопернику числом), содержимое — нет. */
export const rivalHandSize = (state, playerId) =>
  (state.players ?? [])
    .filter(player => String(player.id) !== String(playerId))
    .reduce((sum, player) => sum + (player.hand?.cards ?? []).length, 0);

/** Клетки области моего героя: земля под ним (`.docs/terrain.md`). Пусто — героя на поле нет. */
export const heroAreaCells = (state, playerId) => {
  const hero = ownFighters(state, playerId).find(fighter => fighter.type === 'hero');
  if (hero == null) return [];
  return areaCellIds(state.map, hero.currentPosition).map(String);
};

/** Кто из своих под ударом: `{ id: 0…1 }`, доля как у `exposureValue`. */
export const threatMap = (state, playerId) =>
  Object.fromEntries(
    ownFighters(state, playerId).map(fighter => [
      String(fighter.id),
      exposureValue(state, playerId, fighter.currentPosition),
    ]),
  );

/** Сколько врагов стоят в моей области — плотность для `areaControl`. */
export const enemiesInArea = (state, playerId) => {
  const area = new Set(heroAreaCells(state, playerId));
  return enemyFighters(state, playerId).filter(fighter =>
    area.has(String(fighter.currentPosition)),
  ).length;
};

/**
 * Выходы из моей области для врагов, которые в ней стоят: сумма по врагам числа соседних клеток
 * **вне** области. Ноль — враг заперт (окружение, узкий проход, тело на выходе): это `zoneKeep`.
 */
export const zoneExits = (state, playerId) => {
  const area = new Set(heroAreaCells(state, playerId));
  if (area.size === 0) return 0;
  const nodes = new Map((state.map?.nodes ?? []).map(node => [String(node.id), node]));
  return enemyFighters(state, playerId)
    .filter(fighter => area.has(String(fighter.currentPosition)))
    .reduce((sum, fighter) => {
      const neighbors = nodes.get(String(fighter.currentPosition))?.neighbors ?? [];
      return sum + neighbors.filter(cell => !area.has(String(cell))).length;
    }, 0);
};

/**
 * Узкие места вокруг моего героя: клетки в двух шагах, у которых не больше двух соседей. Грубая мера
 * «где можно встать стеной» — точная геометрия (артикуляции) дороже и появится, когда понадобится.
 */
export const chokePoints = (state, playerId) => {
  const hero = ownFighters(state, playerId).find(fighter => fighter.type === 'hero');
  if (hero == null) return 0;
  const nodes = new Map((state.map?.nodes ?? []).map(node => [String(node.id), node]));
  const heroCell = String(hero.currentPosition);
  const seen = new Set([heroCell]);
  let frontier = [heroCell];
  for (let step = 0; step < 2; step += 1) {
    const next = [];
    for (const cell of frontier) {
      for (const neighbor of nodes.get(cell)?.neighbors ?? []) {
        const key = String(neighbor);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push(key);
      }
    }
    frontier = next;
  }
  let count = 0;
  for (const cell of seen) {
    if (cell === heroCell) continue;
    const neighbors = nodes.get(cell)?.neighbors ?? [];
    if (neighbors.length <= 2) count += 1;
  }
  return count;
};

/** Весь набор признаков решения — то, что кладётся в `situation` (M4). */
export const stateFeatures = (state, playerId) => ({
  rivalHand: rivalHandSize(state, playerId),
  area: heroAreaCells(state, playerId),
  threatened: threatMap(state, playerId),
  enemiesInArea: enemiesInArea(state, playerId),
  zoneExits: zoneExits(state, playerId),
  chokePoints: chokePoints(state, playerId),
});
