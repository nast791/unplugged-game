/**
 * Константы интерфейса: тексты и списки, которые не приходят из контента, но нужны клиенту.
 * Лежат в `shared/constants`, а не в компоненте: это данные, и правятся они в одном месте
 * (пункты меню — лобби и выход, вкладки — карточка героя; советы — контент, `server/content/tips`).
 */
export const MENU_ITEMS = [
  { id: 'campaign', title: 'Кампания' },
  { id: 'table', title: 'Одиночный режим' },
  { id: 'teams', title: 'Командная игра' },
  { id: 'heroes', title: 'Герои' },
  { id: 'history', title: 'История' },
  { id: 'shop', title: 'Магазин' },
  { id: 'settings', title: 'Настройки' },
  { id: 'exit', title: 'Выход' },
];

/** Вкладки карточки героя: порядок и подписи — статика интерфейса, не контент героя. */
export const HERO_CARD_TABS = [
  { id: 'overview', label: 'Обзор' },
  { id: 'tactics', label: 'Тактика' },
  { id: 'deck', label: 'Колода' },
];

export default { HERO_CARD_TABS, MENU_ITEMS };
