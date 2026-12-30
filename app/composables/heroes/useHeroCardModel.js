import { effectiveAttackRange } from '#shared/constants/statuses.js';
import { RULES } from '#shared/constants/tuning.js';

/**
 * Модель карточки героя — один вид данных для страницы героев и окна героя в партии.
 *
 * Карточка строится из сводки пака (`buildHeroSummary`), а в партии к ней подмешивается живое
 * состояние места (`view.players[]`): текущее здоровье, дальность удара с поправкой на статусы,
 * реальные состояния и число предметов, павшие бойцы. Компоненты (`HeroStatsTable`, `HeroItemsList`,
 * `HeroOverviewTab`) видят только эту модель, поэтому правка таблицы или плашки делается один раз.
 *
 * Бойцы в модели — по строке на копию: помощники с `count: 2` дают две строки, а страница героев
 * группирует их обратно в одну с «×2» (`HeroStatsTable { split: false }`). Окно героя показывает
 * каждую копию отдельно: у неё своё здоровье и своё имя в `lost`.
 */
const number = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/** Вид героя из сводки пака: поля, которые читают шапка и вкладка обзора. */
export const heroViewFromPack = pack => {
  if (!pack) return null;
  const face = (pack.fighters ?? []).find(fighter => fighter.type === 'hero');
  return {
    id: pack.id,
    name: pack.name ?? pack.id,
    lore: pack.lore ?? '',
    // цвет героя — фон рубашки колоды, пока у пака нет своей картинки (`cardBack`)
    color: pack.color ?? null,
    cardBack: pack.cardBack ?? null,
    // лимит руки из пака — базовое число флажка; в партии рядом лежит текущий (`player.handLimit`)
    limitHand: Number(pack.limitHand) || null,
    // лимит действий из пака — базовое число флажка; в партии рядом лежит текущий (`view.actionsTotal`)
    limitActions: Number(pack.limitActions) || null,
    portrait: face?.image ?? pack.portrait ?? '',
    heroPortrait: pack.portrait ?? '',
    cosmetics: pack.cosmetics ?? {},
    fighters: pack.fighters ?? [],
    items: pack.items ?? [],
    // колода и её теги: вкладка «Колода» карточки героя (фильтры и статистика)
    cards: pack.cards ?? [],
    tags: pack.tags ?? [],
    // вкладка «Тактика»: готовый текст пака и сложность для звёзд
    tactics: pack.tactics ?? null,
    difficulty: Number(pack.difficulty) || null,
    skill: pack.skill ?? null,
    terrainAffinity: pack.terrainAffinity ?? [],
    statuses: pack.statuses ?? [],
    locked: false,
  };
};

const fighterRows = (fighters = []) =>
  (fighters ?? []).flatMap(fighter => {
    const copies = fighter.type === 'assistant' ? Math.max(1, number(fighter.count, 1)) : 1;
    const hp = number(fighter.hp);
    const attack = number(fighter.attackRange, 1);
    const move = number(fighter.move);

    return Array.from({ length: copies }, (_, index) => ({
      key: `${fighter.type}-${fighter.id}-${index + 1}`,
      // id копии в партии: `buildFighter` добавляет суффикс, только когда копий больше одной
      id: copies > 1 ? `${fighter.id}_${index + 1}` : String(fighter.id),
      group: fighter.type === 'assistant' ? String(fighter.id) : null,
      name: fighter.name ?? fighter.id,
      type: fighter.type,
      dead: false,
      hp: { current: hp, total: hp },
      attack: { current: attack, base: attack },
      move: { current: move, base: move },
    }));
  });

const itemRows = (items = []) =>
  (items ?? []).map(item => ({
    id: String(item.id),
    name: item.name ?? item.id,
    description: item.description ?? '',
    display: item.display ?? null,
    count: number(item.count, 1),
    // витринное состояние (страница героев) и стартовое — по нему живой режим считает собранное
    state: item.state ?? null,
    startState: item.startState ?? item.state ?? null,
    states: item.states ?? [],
    kind: item.kind ?? 'icon',
    src: item.src ?? null,
    color: item.color ?? null,
  }));

/** Живой боец: на поле, в `lost` (пал) или отсутствует вовсе — тогда строка считается павшей. */
const liveFighterOf = (player, row) =>
  [...(player?.fighters ?? []), ...(player?.lost ?? [])].find(
    fighter => String(fighter.id) === String(row.id),
  ) ?? null;

const liveFighterRow = (row, player) => {
  const live = liveFighterOf(player, row);
  const dead = !live || number(live.currentHp) <= 0;
  // павший боец остаётся в таблице серым: его числа — по паспорту, здоровье 0
  if (dead) {
    return { ...row, dead: true, hp: { current: 0, total: row.hp.total } };
  }

  return {
    ...row,
    dead: false,
    hp: { current: number(live.currentHp), total: number(live.startHp, row.hp.total) },
    // удар с поправкой на статусы: «Ослепление» сводит дальность к 1, и карточка показывает то же,
    // что видит бой и подсветка цели
    attack: { current: effectiveAttackRange(live), base: row.attack.base },
    move: { current: number(live.move, row.move.base), base: row.move.base },
  };
};

const copiesOf = (player, item) =>
  (player?.items ?? []).filter(copy => String(copy.group ?? copy.id) === String(item.id));

const liveItemRow = (item, player) => {
  const copies = copiesOf(player, item);

  if (item.display === 'counter') {
    // счётчик-ресурс (осколки): копии в стартовом состоянии партия прячет из проекции,
    // поэтому «собрано» — всё, что пришло в живом состоянии, отличном от стартового
    const startState = item.startState;
    const collected = copies.filter(copy => String(copy.state) !== String(startState));
    return {
      ...item,
      count: collected.length,
      state: collected.length > 0 ? collected[0].state : startState,
    };
  }

  return {
    ...item,
    state: copies[0]?.state ?? item.state,
    count: Math.max(1, copies.length || item.count),
  };
};

/**
 * Модель карточки: без `live` — витрина из пака (страница героев), с `live` — место из партии.
 * @param {object} hero вид героя: `heroViewFromPack` или сводка с полями `fighters`/`items`
 * @param {{live?: object|null, actionsTotal?: number|null}} [options] живой игрок из проекции
 *   (`view.players[]`) и лимит действий текущего хода (`view.actionsTotal`)
 */
export const heroCardModel = (hero, { live = null, actionsTotal = null } = {}) => {
  if (!hero) return null;
  const rows = fighterRows(hero.fighters ?? []);
  const liveRows = live ? rows.map(row => liveFighterRow(row, live)) : rows;

  // лимит действий: базовый из пака героя против выданного в этом ходу (`view.actionsTotal`)
  const actionsBase = Number(hero.limitActions) || Number(RULES.actionsPerTurn) || 0;
  const actionsCurrent = actionsTotal != null ? number(actionsTotal, actionsBase) : actionsBase;
  // лимит руки: базовый из пака против текущего у игрока (эффект может перебить, `player.handLimit`)
  const handBase = number(hero.limitHand);
  const handLive = live?.handLimit ?? live?.limitHand;
  const handCurrent = live && handLive != null ? number(handLive) : handBase;

  return {
    id: hero.id,
    name: hero.name ?? hero.id,
    lore: hero.lore ?? '',
    // цвет и рубашка колоды: заглушка пустой колоды рисует карты их рубашкой или цветом героя
    color: hero.color ?? null,
    cardBack: hero.cardBack ?? null,
    cosmetics: hero.cosmetics ?? {},
    portrait: hero.portrait ?? '',
    heroPortrait: hero.heroPortrait ?? '',
    locked: hero.locked === true,
    skill: hero.skill ?? null,
    terrainAffinity: hero.terrainAffinity ?? [],
    statuses: hero.statuses ?? [],
    // вкладка «Колода»: карты с метками (тип, теги, земли, статусы) и человеческие названия тегов пака
    cards: hero.cards ?? [],
    tags: hero.tags ?? [],
    tactics: hero.tactics ?? null,
    difficulty: Number(hero.difficulty) || null,
    // флажки под шапкой: на витрине числа фиксированные, в партии — текущие, изменившееся подсвечено
    flags: {
      actions: { value: actionsCurrent, base: actionsBase, changed: actionsCurrent !== actionsBase },
      hand: { value: handCurrent, base: handBase, changed: handCurrent !== handBase },
    },
    fighters: liveRows,
    items: live
      ? itemRows(hero.items).map(item => liveItemRow(item, live))
      : itemRows(hero.items),
  };
};

export default heroCardModel;
