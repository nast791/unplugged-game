import { CELLS_LIMIT } from '#shared/helpers/mapGenerator.js';

export const GAME_SETUP_MODE = 'battle';

export const GAME_SETUP_CONTROLS = [
  { value: 'human', label: 'Человек' },
  { value: 'ai', label: 'Компьютер' },
];

export const GAME_SETUP_TIME_LIMITS = [
  { value: '0', label: 'Без лимита' },
  { value: '30', label: '30 секунд' },
  { value: '60', label: '1 минута' },
  { value: '120', label: '2 минуты' },
  { value: '180', label: '3 минуты' },
  { value: '240', label: '4 минуты' },
  { value: '300', label: '5 минут' },
  { value: '360', label: '6 минут' },
  { value: '420', label: '7 минут' },
  { value: '480', label: '8 минут' },
  { value: '540', label: '9 минут' },
  { value: '600', label: '10 минут' },
];

export const GAME_SETUP_CELLS_OPTIONS = [
  { value: 'auto', label: 'Авто' },
  ...Array.from({ length: CELLS_LIMIT.max - CELLS_LIMIT.min + 1 }, (_, index) => {
    const cells = CELLS_LIMIT.min + index;
    return { value: String(cells), label: `${cells} клеток` };
  }),
];
