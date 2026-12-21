/**
 * Вся подсветка КЛЕТОК доски — в одном месте: тон фазы, кольцо, гало и волна.
 * Таблица «триггер → цвет → свечение» — `.docs/highlights.md`.
 *
 * Клетку подсвечивают: `placementCells` (область расстановки), `highlightedCellIds` (ходы перемещения,
 * клетки окон защиты и выбора), `dropCellId` (перетаскивание карты/фишки). Кандидаты-бойцы своих клеток
 * не подсвечивают — их подсветка живёт на фишках. Кто из них активен — решает `useBoardMap.js`; цвета и
 * толщины — только здесь.
 */
import { PLACEMENT } from '~/composables/ui/useBoardGeometry.js';
import { FRAME_TONES } from '~/constants/frames.js';

/**
 * Тон подсветки клеток по фазе (решение владельца): в атаке клетки под кандидатами в цели красятся как
 * активная карта и гекс в окне битвы (светлое золото), в защите — как карта и гекс защиты (циан).
 * Обе «аккуратные»: тонкое кольцо и мягкое свечение. Тона берутся из `FRAME_TONES`, чтобы доска и окно
 * битвы не разъезжались.
 */
export const PHASE_HIGHLIGHT = {
  attack: { tone: FRAME_TONES.active.solid, glow: '242, 210, 154', ring: 2, wave: 4 },
  defense: { tone: FRAME_TONES.defense.solid, glow: '34, 211, 238', ring: 2, wave: 4 },
};

/** Тон клетки вне особых фаз — `PLACEMENT.free` (циан). */
export const phaseHighlightOf = phase => PHASE_HIGHLIGHT[String(phase ?? '')] ?? null;

/**
 * Кольцо-кандидат: тонкая расходящаяся волна. Под курсором она чуть шире и интенсивнее — там бросок
 * уже решён; сама клетка при этом выглядит как свободная (решение владельца).
 */
export const CELL_WAVE = { near: 2, far: 16, width: 6, peak: 0.22 };
export const DROP_WAVE = { near: 4, far: 20, width: 7, peak: 0.32 };

/** Уровень гало: 0 — занятая в расстановке, 1 — доступная, 2 — кандидат фазы. */
export const cellGlowLevel = ({ busy, highlighted }) => {
  if (busy) return 0;
  return highlighted ? 2 : 1;
};

/**
 * Градиент кольца. История решений владельца: сначала «градиент слабенький, давай как на рамке подсказки
 * вверху», потом «вырвиглазный — сделай красивее», потом «более заметный, без белого и голубого».
 * Итог: два насыщенных конца без светлого шва — тон фазы переходит в фиолетовый `#8b5cf6`
 * (в тон засветам фона экрана). У атаки и защиты оба конца держат тон фазы (золото/циан).
 */
const RING_END = '#8b5cf6';

const ringGradient = ({ radius, tone, neat }) => ({
  strokeLinearGradientStartPoint: { x: -radius * 0.9, y: -radius * 0.9 },
  strokeLinearGradientEndPoint: { x: radius * 0.9, y: radius * 0.9 },
  strokeLinearGradientColorStops: neat ? [0, tone, 1, tone] : [0, tone, 1, RING_END],
});

/**
 * Гало клетки: кольцо со свечением. Цвета у него те же, что у обводки, — тот же градиент (решение
 * владельца: «свечение должно совпадать по цветам с обводкой»). В атаке и защите кольцо тоньше (`neat`).
 * Под курсором при перетаскивании гало **не толще** — отличается только волна (`DROP_WAVE`).
 */
const glowLayer = ({ radius, tone, neat, level, expand, share }) => {
  const ringRadius = radius + PLACEMENT.stroke + 1 + expand;
  return {
    radius: ringRadius,
    stroke: tone,
    ...ringGradient({ radius: ringRadius, tone, neat }),
    strokeWidth: (neat ? 6 : 10) + expand,
    opacity: level ? (0.14 + 0.07 * level) * share : 0,
    listening: false,
  };
};

export const cellGlowConfig = ({ radius, tone, neat, level }) =>
  level ? glowLayer({ radius, tone, neat, level, expand: 0, share: 1 }) : null;

/**
 * Два слоя гало одним градиентом: плотное кольцо у клетки и широкое, полупрозрачное — снаружи.
 * Так свечение тает наружу, не меняя цвета, и не спорит с обводкой.
 */
export const cellGlowLayers = ({ radius, tone, neat, level }) =>
  level
    ? [
        glowLayer({ radius, tone, neat, level, expand: 0, share: 1 }),
        glowLayer({ radius, tone, neat, level, expand: 6, share: 0.45 }),
      ]
    : [];

/** Волна клетки: пульсирующее кольцо ожидания клика. */
export const cellPulseConfig = ({ radius, tone, neat, drop }) => {
  const wave = drop ? DROP_WAVE : CELL_WAVE;
  const width = neat?.wave ?? wave.width;
  return {
    radius: radius + PLACEMENT.stroke + 2,
    stroke: tone,
    strokeWidth: width,
    opacity: 0,
    listening: false,
    pulseRing: true,
    baseRadius: radius,
    pulseNear: wave.near,
    pulseFar: wave.far,
    pulseWidth: width,
    pulsePeak: wave.peak,
  };
};

/**
 * Кольцо активной клетки: `PLACEMENT.stroke` единиц тоном фазы. **Занятая в расстановке клетка не
 * обводится ничем** (решение владельца) — кольца у неё нет вовсе. В атаке и защите кольцо тоньше.
 */
export const cellRingConfig = ({ radius, tone, busy, neat }) => {
  if (busy) return null;
  const ringRadius = radius + PLACEMENT.stroke;
  return {
    radius: ringRadius,
    fill: undefined,
    opacity: 1,
    stroke: tone,
    ...ringGradient({ radius: ringRadius, tone, neat }),
    strokeWidth: neat ? neat.ring : PLACEMENT.stroke,
    shadowColor: tone,
    shadowBlur: neat ? 12 : 0,
    shadowOpacity: neat ? 0.6 : 0,
    listening: false,
  };
};
/** Область клетки: кружок плюс кольцо-кандидат и свечение, которые рисуются снаружи. */
export const cellAreaRadius = radius => radius + PLACEMENT.stroke + PLACEMENT.hit;

export const cellHitConfig = radius => ({
  radius: cellAreaRadius(radius),
  fill: 'transparent',
  listening: true,
});
