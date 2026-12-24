// Все данные подсветок доски: цвета, толщины, свечения и волны — клетки и фишки вместе, без импортов
// из других файлов. Логика (какой триггер включается и как собирается конфиг) — useBoardCellHighlights.js
// и useBoardFighterHighlights.js; таблица «триггер → цвет → свечение» — .docs/highlights.md.

// Клетки

// Тона выбора — общие для доски и рамок карт окна битвы (их читает `frames.js`): светлое золото у
// активной карты и гекса, циан — у карты и гекса защиты.
export const ACTIVE_TONE = { light: '#fff3d6', deep: '#f2d29a', solid: '#f2d29a' };
export const DEFENSE_TONE = { light: '#7ae4f5', deep: '#1996aa', solid: '#22d3ee' };

// Тон подсветки клетки вне особой фазы — циан. Им горят свободная клетка расстановки, кандидат фазы
// и клетка под курсором при перетаскивании карты или фишки.
export const CELL_TONE = '#22d3ee';

// Тон и толщина подсветки клеток в фазах атаки и защиты: `glow` — тот же тон каналами rgb для ореола
// кандидата-фишки, `ring` и `wave` — толщины кольца и волны.
export const PHASE_HIGHLIGHT = {
  attack: { tone: ACTIVE_TONE.solid, glow: '242, 210, 154', ring: 2, wave: 4 },
  defense: { tone: DEFENSE_TONE.solid, glow: '34, 211, 238', ring: 2, wave: 4 },
};

// Кольцо клетки-кандидата и область клика: `stroke` — толщина кольца, `glow` — запасной размер свечения,
// `hit` — насколько область клика выходит за кружок (кольцо и свечение рисуются снаружи).
export const PLACEMENT = { stroke: 3, glow: 14, hit: 15 };

// Доля радиуса, на которую уходят концы диагонального градиента кольца (общая для клеток и фишек).
export const RING_GRADIENT_SPREAD = 0.9;

// Кольцо клетки: диагональный градиент от тона фазы к фиолетовому; в атаке и защите оба конца — тон фазы.
// `shadow` — свечение кольца в этих фазах.
export const CELL_RING = {
  gradientEnd: '#8b5cf6',
  shadow: { blur: 12, opacity: 0.6 },
};

// Гало клетки: два слоя того же градиента — плотное кольцо у клетки и наружное шире и полупрозрачнее.
// `offset` — зазор от кольца клетки (`PLACEMENT.stroke`), `width` — толщина ближнего слоя (в фазах тоньше),
// `alpha` — плотность уровня: base + step × уровень (1 — свободная клетка, 2 — кандидат фазы).
export const CELL_GLOW = {
  offset: 1,
  width: { plain: 10, neat: 6 },
  outer: { expand: 6, share: 0.45 },
  alpha: { base: 0.14, step: 0.07 },
};

// Волна клетки-кандидата: расходится от клетки и пульсирует, пока ждут клик.
export const CELL_WAVE = { near: 2, far: 16, width: 6, peak: 0.22 };

// Волна клетки под курсором при перетаскивании карты или фишки: бросок уже решён — шире и ярче.
export const DROP_WAVE = { near: 4, far: 20, width: 7, peak: 0.32 };

// У волны свой зазор от кольца клетки: её радиус — `PLACEMENT.stroke + CELL_PULSE_OFFSET`.
export const CELL_PULSE_OFFSET = 2;

// Фишки бойцов

// Кандидат выбора цели умения: мини-градиент от светлого красного к насыщенному.
export const EFFECT_TONE = {
  light: '#f87171',
  deep: '#ef4444',
  solid: '#ef4444',
};

// Выбранный боец: насыщенный трёхстопный градиент обводки — золото → акцент → красный.
export const SELECTED_GRADIENT = {
  gold: ACTIVE_TONE.solid,
  bright: '#ff8f60',
  red: '#df301c',
};

// Толщины кольца фишки: кандидат вне фаз (`width`), отмеченная цель (`picked`), кольцо выборов и ролей
// в фазах (`neat`), выбранный боец (`selected`).
export const FIGHTER_RING = { width: 5, picked: 7, neat: 3, selected: 3 };

// Волна фишки: как у клетки, но мельче; у кандидата фазы тоньше (`neat`), `base` — доля радиуса клетки,
// от которой она расходится.
export const FIGHTER_WAVE = { near: 2, far: 14, width: 5, peak: 0.3, neat: 4, base: 0.92 };

// Ореол под фишкой: тон и плотность у фишки (`alpha`) и к краю (`tail`); у выбранного бойца и отмеченной
// цели — свои тон и альфы.
export const FIGHTER_GLOW = {
  tone: '255, 127, 80',
  selectedTone: '255, 143, 96',
  alpha: 0.9,
  tail: 0.75,
  neatAlpha: 0.62,
  neatTail: 0.46,
  selectedAlpha: 0.6,
  selectedTail: 0.28,
};

// Кольцо фишки: прозрачность, когда фишка ничем не выделена, и размытие/плотность свечения контура
// у кандидата и у выбранного бойца.
export const FIGHTER_HALO = {
  idleOpacity: 0.35,
  blur: { candidate: 14, selected: 18 },
  opacity: { candidate: 0.8, selected: 1 },
};

// Пятно под фишкой: доля клетки, которую оно может занять, сдвиг контактной тени вниз, вылет ореола
// за фишку (обычный и у отмеченной цели), пропорции пятна и границы затухания.
export const FIGHTER_SHADOW = {
  room: 0.93,
  drop: 0.42,
  reach: { plain: 1.18, selected: 1.2 },
  xScale: 1.06,
  yScale: 0.92,
  yMin: 2,
  edge: { start: 0.02, fade: 0.16, end: 0.95 },
  dropFill: { solid: 'rgba(15, 23, 42, 0.55)', clear: 'rgba(15, 23, 42, 0)' },
};
