/**
 * Константы интерфейса: тексты и списки, которые не приходят из контента, но нужны клиенту.
 * Лежат в `shared/constants`, а не в компоненте: это данные, и правятся они в одном месте
 * (пункты меню — лобби и выход, вкладки — карточка героя; советы — контент, `server/content/tips`).
 */
export const MENU_ITEMS = [
  { id: 'campaign', title: 'Кампания' },
  { id: 'table', title: 'Битва' },
  { id: 'heroes', title: 'Герои' },
  { id: 'shop', title: 'Магазин' },
  { id: 'achievements', title: 'Достижения' },
  { id: 'help', title: 'Справка' },
  { id: 'settings', title: 'Настройки' },
  { id: 'exit', title: 'Выход' },
];

/** Вкладки карточки героя: порядок и подписи — статика интерфейса, не контент героя. */
export const HERO_CARD_TABS = [
  { id: 'overview', label: 'Обзор' },
  { id: 'tactics', label: 'Тактика' },
  { id: 'deck', label: 'Колода' },
];

/** Доступные аватары профиля: список общий для окна профиля и проверки на сервере. */
export const PROFILE_AVATAR_ICONS = [
  'lucide:user-round',
  'lucide:cat',
  'lucide:ghost',
  'lucide:flame',
  'lucide:snowflake',
  'lucide:bird',
];

export default { HERO_CARD_TABS, MENU_ITEMS, PROFILE_AVATAR_ICONS };
