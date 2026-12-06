/**
 * Земли: палитра и их текстуры. Это контент, а не клиентские константы: клиент получает её
 * с сервера (`/api/content/terrains`), файлы плиток — из `images/` того же каталога
 * (`/api/content/terrains/images/{файл}`). Земли растут главами, поэтому новая земля — запись здесь
 * плюс файл, а не правка доски. Движок о землях не знает: он работает с id как со строкой, а список
 * земель в генератор приходит отсюда (`MAP_TERRAIN_IDS`).
 *
 * `color` — заливка клетки и цвет в легенде. `tile` — картинка клетки: цельный кадр, доска кладёт
 * его квадратом по размеру клетки и режет кругом или сектором; повтора и растяжения нет.
 * Цвет узора в палитре не хранится: плитка уже цветная, красить её нечем.
 */
export const terrains = {
  ice: {
    id: 'ice',
    name: 'Лёд',
    color: '#A8D1EB',
    tile: { file: 'ice-plates.webp' },
  },
  forest: {
    id: 'forest',
    name: 'Лес',
    color: '#4C8527',
    tile: { file: 'forest-moss.webp' },
  },
  mountains: {
    id: 'mountains',
    name: 'Горы',
    color: '#94A3B8',
    tile: { file: 'mountain-ridges.webp' },
  },
  lava: {
    id: 'lava',
    name: 'Лава',
    color: '#E84E0F',
    tile: { file: 'lava-plates.webp' },
  },
  desert: {
    id: 'desert',
    name: 'Пустыня',
    color: '#F0DFA8',
    tile: { file: 'desert-dunes.webp' },
  },
  water: {
    id: 'water',
    name: 'Вода',
    color: '#0099B8',
    tile: { file: 'water-marble.webp' },
  },
  spider: {
    id: 'spider',
    name: 'Паучье логово',
    color: '#B89F82',
    tile: { file: 'spider-lair.webp' },
  },
  swamp: {
    id: 'swamp',
    name: 'Болото',
    color: '#829B35',
    tile: { file: 'swamp-fen.webp' },
  },
  fungus: {
    id: 'fungus',
    name: 'Грибная поросль',
    color: '#1D6A73',
    tile: { file: 'fungus-scene.webp' },
  },
  poppy: {
    id: 'poppy',
    name: 'Маковые поля',
    color: '#FF7366',
    tile: { file: 'poppy-meadow.webp' },
  },
  dead: {
    id: 'dead',
    name: 'Мёртвые земли',
    color: '#857D75',
    tile: { file: 'dead-lands.webp' },
  },
  jungle: {
    id: 'jungle',
    name: 'Джунгли',
    color: '#1A4D33',
    tile: { file: 'jungle-canopy.webp' },
  },
};

/** Все земли контента: генератор получает этот список с сервера, а не из движка. */
export const TERRAIN_IDS = Object.keys(terrains);

/**
 * Земли, выключенные из генерации: тип остаётся в палитре, правилах и на доске, но на новые карты
 * не попадает. Список пуст — на карты идут все земли.
 */
export const MAP_TERRAIN_EXCLUDED = [];

export const MAP_TERRAIN_IDS = TERRAIN_IDS.filter(id => !MAP_TERRAIN_EXCLUDED.includes(id));

/** Запись палитры или `null`: для «ещё не загрузили» клиенту нужен ответ без исключения. */
export const terrainInfo = id => terrains[String(id ?? '')] ?? null;

const requireTerrain = id => {
  const info = terrainInfo(id);
  if (!info) throw new Error(`Неизвестная земля "${String(id ?? '')}"`);
  return info;
};

export const terrainName = id => terrainInfo(id)?.name ?? String(id ?? '');

export const terrainColor = id => requireTerrain(id).color;

/** Файлы плиток, объявленные палитрой: по этому списку маршрут картинок пускает запрос. */
export const tileFiles = () => new Set(Object.values(terrains).map(terrain => terrain.tile.file));

export default terrains;
