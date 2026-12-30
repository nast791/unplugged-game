/**
 * Константы интерфейса: тексты и списки, которые не приходят из контента, но нужны клиенту.
 * Лежат в `shared/constants`, а не в компоненте: это данные, и правятся они в одном месте
 * (пункты меню — лобби и выход, вкладки — карточка героя; советы — контент, `server/content/tips`).
 */
export const MENU_ITEMS = [
  { id: 'campaign', title: 'Кампания' },
  { id: 'battle', title: 'Битва' },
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
  { id: 'settings', label: 'Настройки' },
];

/** Доступные иконки аватара профиля: список общий для окна профиля и проверки на сервере. */
export const PROFILE_AVATAR_ICONS = [
  'lucide:user-round',
  'lucide:cat',
  'lucide:ghost',
  'lucide:flame',
  'lucide:snowflake',
  'lucide:bird',
];

/** Аватар, который получает каждый новый игрок. */
export const DEFAULT_PROFILE_AVATAR = '/images/ui/avatar-default.webp';

/** Титул по умолчанию, пока игрок не получил другой. */
export const DEFAULT_PROFILE_TITLE = 'Новичок';

/** Подпись кампании, пока бэкенд не прислал состояние. */
export const DEFAULT_CAMPAIGN_LABEL = 'Не начата';

/** Вкладки окна профиля: порядок и подписи — статика интерфейса. */
export const PROFILE_TABS = [
  { id: 'overview', label: 'Обзор' },
  { id: 'avatar', label: 'Аватар и титул' },
  { id: 'statistics', label: 'Статистика' },
];

export default {
  DEFAULT_CAMPAIGN_LABEL,
  DEFAULT_PROFILE_AVATAR,
  DEFAULT_PROFILE_TITLE,
  HERO_CARD_TABS,
  MENU_ITEMS,
  PROFILE_AVATAR_ICONS,
  PROFILE_TABS,
};
