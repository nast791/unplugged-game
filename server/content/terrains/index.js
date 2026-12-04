/**
 * Земли: палитра и их текстуры. Это контент, а не клиентские константы: клиент получает её
 * с сервера (`/api/content/terrains`), файлы плиток — из `images/` того же каталога
 * (`/api/content/terrains/images/{файл}`). Земли растут главами, поэтому новая земля — запись здесь
 * плюс файл, а не правка доски. Движок о землях не знает: он работает с id как со строкой, а список
 * земель в генератор приходит отсюда (`MAP_TERRAIN_IDS`).
 *
 * `color` — заливка клетки и цвет в легенде. `tile` — картинка клетки: `fit: 'square'` — цельная
 * сцена, вписывается в клетку целиком; без него плитка повторяется с запасом `diameter`.
 * Цвет узора в палитре не хранится: плитка уже цветная, красить её нечем.
 */
export const terrains = {
  ice: {
    id: 'ice',
    name: 'Лёд',
    color: '#CFE9F7',
    tile: { file: 'ice-plates.webp', pixels: 1024, diameter: 1.05 },
  },
  forest: {
    id: 'forest',
    name: 'Лес',
    color: '#349948',
    tile: { file: 'forest-canopy.webp', pixels: 512, diameter: 1.05 },
  },
  mountains: {
    id: 'mountains',
    name: 'Горы',
    color: '#C2CBD8',
    tile: { file: 'mountain-ridges.webp', pixels: 1024, diameter: 1.05 },
  },
  lava: {
    id: 'lava',
    name: 'Лава',
    color: '#e8453a',
    tile: { file: 'lava-veins.webp', pixels: 512, diameter: 1.05 },
  },
  desert: {
    id: 'desert',
    name: 'Пустыня',
    color: '#F0DFA8',
    tile: { file: 'desert-dunes.webp', pixels: 1024, fit: 'square' },
  },
  water: {
    id: 'water',
    name: 'Вода',
    color: '#2E9FB8',
    tile: { file: 'water-marble.webp', pixels: 512, diameter: 1.05 },
  },
  crystal: {
    id: 'crystal',
    name: 'Кристаллы',
    color: '#B9A6E8',
    tile: { file: 'crystal-druse.webp', pixels: 1024, fit: 'square' },
  },
  swamp: {
    id: 'swamp',
    name: 'Болото',
    color: '#8FA83E',
    tile: { file: 'swamp-fen.webp', pixels: 1024, fit: 'square' },
  },
  fungus: {
    id: 'fungus',
    name: 'Грибная поросль',
    color: '#4E8FA0',
    tile: { file: 'fungus-scene.webp', pixels: 1024, fit: 'square' },
  },
  poppy: {
    id: 'poppy',
    name: 'Маковые поля',
    color: '#E2544A',
    tile: { file: 'poppy-meadow.webp', pixels: 1024, fit: 'square' },
  },
  dead: {
    id: 'dead',
    name: 'Мёртвые земли',
    color: '#8C8478',
    tile: { file: 'dead-lands.webp', pixels: 1024, fit: 'square' },
  },
  jungle: {
    id: 'jungle',
    name: 'Джунгли',
    color: '#40946E',
    tile: { file: 'jungle-canopy.webp', pixels: 1024, fit: 'square' },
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
