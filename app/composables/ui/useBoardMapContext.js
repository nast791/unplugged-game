import { inject, provide } from 'vue';

// Ключ строкой, а не символом: модули доски — один экран, а строку проще подставить в тест.
export const BOARD_MAP_KEY = 'board-map';

export const provideBoardMap = map => provide(BOARD_MAP_KEY, map);

export const useBoardMapContext = () => {
  const map = inject(BOARD_MAP_KEY);
  if (!map) throw new Error('Молекулы доски используются только внутри Board.vue');
  return map;
};
