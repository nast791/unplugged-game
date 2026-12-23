import anubis from './heroes/anubis/index.js';
import anubisCards from './heroes/anubis/cards.js';
import dorothy from './heroes/dorothy/index.js';
import dorothyCards from './heroes/dorothy/cards.js';
import eva from './heroes/eva/index.js';
import evaCards from './heroes/eva/cards.js';
import ifrit from './heroes/ifrit/index.js';
import ifritCards from './heroes/ifrit/cards.js';
import medusa from './heroes/medusa/index.js';
import medusaCards from './heroes/medusa/cards.js';
import snowQueen from './heroes/snow-queen/index.js';
import snowQueenCards from './heroes/snow-queen/cards.js';

/**
 * Реестр контента: герои и карты собираются здесь явно.
 * Раньше это делал `import.meta.glob`, но в собранном Nitro-сервере он не работает
 * (`globalThis._importMeta_.glob is not a function`) — API отвечал 500. Новый герой добавляется
 * двумя строками (пак + его колода), фиксированная карта — одной.
 */
const withCards = (hero, cards) => ({ ...hero, cards });

export const heroes = {
  [anubis.id]: withCards(anubis, anubisCards),
  [dorothy.id]: withCards(dorothy, dorothyCards),
  [eva.id]: withCards(eva, evaCards),
  [ifrit.id]: withCards(ifrit, ifritCards),
  [medusa.id]: withCards(medusa, medusaCards),
  [snowQueen.id]: withCards(snowQueen, snowQueenCards),
};

/**
 * Герой вне выбора в лобби: Медуза — эталон оригинала (`.docs/hero-balance.md` §7), в сезон она не идёт.
 * Пак, карты и замеры у неё остаются: по эталону видно, равны ли наши герои.
 */
const UNPLAYABLE_HERO_IDS = ['medusa'];

/** Что лобби предлагает выбрать (`/api/content/setup`): весь пул, кроме эталонов. */
export const selectableHeroes = Object.fromEntries(
  Object.entries(heroes).filter(([id]) => !UNPLAYABLE_HERO_IDS.includes(id)),
);

/**
 * Фиксированных карт сейчас нет: поле собирает генератор по сиду партии (`mapId: 'generated'`).
 * Реестр оставлен пустым объектом — на него смотрят валидация запроса и список карт в лобби.
 */
export const maps = {};

/** Палитра земель — тоже контент: клиент получает её с сервера (`/api/content/terrains`). */
export { terrains } from './terrains/index.js';

/** Вид статусов бойца — контент: клиент получает палитру с сервера (`/api/content/statuses`). */
export { statuses } from './statuses/index.js';

/** Фоны экрана партии — контент: клиент получает список с сервера (`/api/content/backgrounds`). */
export { backgrounds } from './backgrounds/index.js';

/** Текущий сезон — контент: клиент получает номер, название и описание (`/api/content/season`). */
export { season } from './season/index.js';

/** Советы лобби — контент: клиент получает их список с сервера (`/api/content/tips`). */
export { tips } from './tips/index.js';

// Достижения и профиль игрока — контент: списки и статусы отдают /api/content/achievements и /api/profile.
export { achievements } from './achievements/index.js';
export { playerProfile } from './profile/index.js';
