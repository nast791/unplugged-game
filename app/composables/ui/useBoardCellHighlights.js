// Сборка конфигов подсветки КЛЕТОК: кто и когда подсвечивается — решает useBoardMap, данные
// (цвета, толщины, свечение, волны) — app/constants/highlights.js, таблица триггеров — .docs/highlights.md.
// Клетку подсвечивают: `placementCells` (область расстановки), `highlightedCellIds` (ходы перемещения,
// клетки окон защиты и выбора), `dropCellId` (перетаскивание карты/фишки). Кандидаты-бойцы своих клеток
// не подсвечивают — их подсветка живёт на фишках.
import {
  CELL_GLOW,
  CELL_PULSE_OFFSET,
  CELL_RING,
  CELL_WAVE,
  DROP_WAVE,
  PHASE_HIGHLIGHT,
  PLACEMENT,
  RING_GRADIENT_SPREAD,
} from '~/constants/highlights.js';

export const phaseHighlightOf = phase => PHASE_HIGHLIGHT[String(phase ?? '')] ?? null;

// Уровень гало: 0 — занятая в расстановке, 1 — доступная, 2 — кандидат фазы.
export const cellGlowLevel = ({ busy, highlighted }) => {
  if (busy) return 0;
  return highlighted ? 2 : 1;
};

// Диагональный градиент кольца: вне фаз тон уходит в фиолетовый, в фазах оба конца — тон фазы.
const ringGradient = ({ radius, tone, neat }) => ({
  strokeLinearGradientStartPoint: {
    x: -radius * RING_GRADIENT_SPREAD,
    y: -radius * RING_GRADIENT_SPREAD,
  },
  strokeLinearGradientEndPoint: {
    x: radius * RING_GRADIENT_SPREAD,
    y: radius * RING_GRADIENT_SPREAD,
  },
  strokeLinearGradientColorStops: neat ? [0, tone, 1, tone] : [0, tone, 1, CELL_RING.gradientEnd],
});

const glowLayer = ({ radius, tone, neat, level, expand, share }) => {
  const ringRadius = radius + PLACEMENT.stroke + CELL_GLOW.offset + expand;
  return {
    radius: ringRadius,
    stroke: tone,
    ...ringGradient({ radius: ringRadius, tone, neat }),
    strokeWidth: CELL_GLOW.width[neat ? 'neat' : 'plain'] + expand,
    opacity: level ? (CELL_GLOW.alpha.base + CELL_GLOW.alpha.step * level) * share : 0,
    listening: false,
  };
};

export const cellGlowConfig = ({ radius, tone, neat, level }) =>
  level ? glowLayer({ radius, tone, neat, level, expand: 0, share: 1 }) : null;

// Два слоя гало одним градиентом: плотное кольцо у клетки и широкое полупрозрачное снаружи.
export const cellGlowLayers = ({ radius, tone, neat, level }) =>
  level
    ? [
        glowLayer({ radius, tone, neat, level, expand: 0, share: 1 }),
        glowLayer({
          radius,
          tone,
          neat,
          level,
          expand: CELL_GLOW.outer.expand,
          share: CELL_GLOW.outer.share,
        }),
      ]
    : [];

// Волна клетки: пульсирующее кольцо ожидания клика; под курсором — своя, шире и ярче.
export const cellPulseConfig = ({ radius, tone, neat, drop }) => {
  const wave = drop ? DROP_WAVE : CELL_WAVE;
  const width = neat?.wave ?? wave.width;
  return {
    radius: radius + PLACEMENT.stroke + CELL_PULSE_OFFSET,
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

// Кольцо активной клетки: занятая в расстановке не обводится ничем; в фазах кольцо тоньше и со свечением.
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
    shadowBlur: neat ? CELL_RING.shadow.blur : 0,
    shadowOpacity: neat ? CELL_RING.shadow.opacity : 0,
    listening: false,
  };
};

// Область клетки: кружок плюс кольцо-кандидат и свечение, которые рисуются снаружи.
export const cellAreaRadius = radius => radius + PLACEMENT.stroke + PLACEMENT.hit;

export const cellHitConfig = radius => ({
  radius: cellAreaRadius(radius),
  fill: 'transparent',
  listening: true,
});
