/**
 * Фоны экрана партии — контент, а не клиентские константы: клиент получает список с сервера
 * (`/api/content/backgrounds`), кадры — из `images/` того же каталога
 * (`/api/content/backgrounds/images/{файл}`). Новый фон — файл и запись здесь: код настроек, экрана
 * и обводок поля не трогается.
 *
 * `tone` — данные об ассете: по нему выбираются обводки поля (`BOARD_STROKE` в
 * `shared/constants/tuning.js`); какой тон у кадра, печатает `node tests/support/image-tone.mjs`.
 * `title` — подпись под плиткой в настройках, её же читает экран и ничего не хардкодит.
 */
export const backgrounds = {
  dark: {
    id: 'dark',
    title: 'Темный графит',
    file: 'screen-dark.webp',
    tone: 'dark',
  },
  light: {
    id: 'light',
    title: 'Светлый кварц',
    file: 'screen-light.webp',
    tone: 'light',
  },
};

/** Фон по умолчанию: его берёт экран, пока игрок ничего не выбрал (`DEFAULT_BACKGROUND_ID`). */
export const DEFAULT_BACKGROUND_ID = 'dark';

export const backgroundById = id =>
  backgrounds[String(id ?? '')] ?? backgrounds[DEFAULT_BACKGROUND_ID];

/** Файлы, которые имеет право отдать маршрут картинки. */
export const backgroundFiles = () =>
  new Set(Object.values(backgrounds).map(background => background.file));

export default backgrounds;
