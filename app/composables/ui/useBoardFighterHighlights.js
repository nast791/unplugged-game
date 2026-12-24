// Сборка конфигов подсветки ФИШЕК БОЙЦОВ: кто и когда подсвечивается — решает useBoardMap, данные
// (цвета, толщины, свечение) — app/constants/highlights.js, таблица триггеров — .docs/highlights.md.
// Фишку подсвечивают: `selectedFighterId` (выбор игрока), `pickedFighterIds` (отметка в окне),
// `framedFighterIds` (рамка фазы), `highlightedFighterIds` (кандидаты фазы и целей). Постоянных меток
// ролей на фишках нет: кто бьёт и кто защищается, видно в окне битвы. Флаги собирает `fighterStateOf`.
import { tokenRadius } from '~/composables/ui/useBoardGeometry.js';
import {
  ACTIVE_TONE,
  DEFENSE_TONE,
  EFFECT_TONE,
  FIGHTER_GLOW,
  FIGHTER_HALO,
  FIGHTER_RING,
  FIGHTER_SHADOW,
  FIGHTER_WAVE,
  RING_GRADIENT_SPREAD,
  SELECTED_GRADIENT,
} from '~/constants/highlights.js';

const selectedRingGradient = radius => ({
  strokeLinearGradientStartPoint: {
    x: -radius * RING_GRADIENT_SPREAD,
    y: -radius * RING_GRADIENT_SPREAD,
  },
  strokeLinearGradientEndPoint: {
    x: radius * RING_GRADIENT_SPREAD,
    y: radius * RING_GRADIENT_SPREAD,
  },
  // три тона без плоских участков: золото → accent-bright → красный
  strokeLinearGradientColorStops: [
    0,
    SELECTED_GRADIENT.gold,
    0.5,
    SELECTED_GRADIENT.bright,
    1,
    SELECTED_GRADIENT.red,
  ],
});

// Тон роли боя: атакующий — светлое золото, защитник — циан (как рамки карт в окне битвы).
export const fighterRoleTone = state => {
  if (state.attacker) return ACTIVE_TONE.solid;
  if (state.defender) return DEFENSE_TONE.solid;
  return null;
};

// Тон кольца и волны: роль боя, выбранный — золото, кандидат вне боя — акцент, в бою — тон фазы.
export const fighterTone = (state, neat) => {
  if (state.effectSelected) return ACTIVE_TONE.solid;
  if (state.effect) return EFFECT_TONE.solid;
  const role = fighterRoleTone(state);
  if (role) return role;
  if (state.selected) return ACTIVE_TONE.solid;
  if (!(state.framed || state.highlighted || state.picked)) return 'transparent';
  return neat ? neat.tone : 'transparent';
};

// Кольцо фишки — всегда вплотную к краю фишки (`tokenRadius` + половина обводки), а не по границе клетки.
export const fighterHaloConfig = ({ radius, state, neat }) => {
  const alive = Boolean(
    state.attacker ||
    state.defender ||
    state.effect ||
    state.framed ||
    state.highlighted ||
    state.marked ||
    state.picked ||
    state.accent ||
    state.candidate,
  );
  const tone = fighterTone(state, neat);
  const role = fighterRoleTone(state);
  const effect = Boolean(state.effect);
  const effectSelected = Boolean(state.effectSelected);
  // у роли боя, выбора эффекта, отмеченной цели и кандидата фазы кольцо одной толщины
  const candidateWidth = neat ? FIGHTER_RING.neat : FIGHTER_RING.width;
  const selected = state.selected && state.selectedRing;
  const chosen = effect
    ? FIGHTER_RING.neat
    : role
      ? FIGHTER_RING.neat
      : state.picked
        ? neat
          ? FIGHTER_RING.neat
          : FIGHTER_RING.picked
        : state.framed || state.highlighted
          ? candidateWidth
          : selected
            ? FIGHTER_RING.selected
            : 0;
  const ringRadius = tokenRadius(radius) + chosen / 2;
  const glowing = selected || effect || role || neat;
  // у роли боя и выбора эффекта обводка — мини-градиент: светлый конец к чуть более тёмному своему тону
  const ringTone = effectSelected
    ? ACTIVE_TONE
    : effect
      ? EFFECT_TONE
      : state.attacker
        ? ACTIVE_TONE
        : state.defender
          ? DEFENSE_TONE
          : null;
  const roleRing = ringTone
    ? {
        strokeLinearGradientStartPoint: {
          x: -ringRadius * RING_GRADIENT_SPREAD,
          y: -ringRadius * RING_GRADIENT_SPREAD,
        },
        strokeLinearGradientEndPoint: {
          x: ringRadius * RING_GRADIENT_SPREAD,
          y: ringRadius * RING_GRADIENT_SPREAD,
        },
        strokeLinearGradientColorStops: [0, ringTone.light, 1, ringTone.deep],
      }
    : null;
  return {
    radius: ringRadius,
    fill: 'transparent',
    opacity: alive ? 1 : FIGHTER_HALO.idleOpacity,
    stroke: tone,
    // у выбора обводка градиентная: светлое золото → кирпичный
    ...(selected ? selectedRingGradient(ringRadius) : null),
    ...roleRing,
    strokeWidth: tone === 'transparent' ? 0 : chosen,
    // мягкое свечение вокруг контура: у выбора, роли боя и выбора эффекта — одна структура
    shadowColor: effectSelected
      ? ACTIVE_TONE.solid
      : effect
        ? EFFECT_TONE.solid
        : selected
          ? SELECTED_GRADIENT.bright
          : tone,
    shadowBlur:
      effect || role
        ? FIGHTER_HALO.blur.candidate
        : selected
          ? FIGHTER_HALO.blur.selected
          : glowing
            ? FIGHTER_HALO.blur.candidate
            : 0,
    shadowOpacity:
      effect || role
        ? FIGHTER_HALO.opacity.candidate
        : selected
          ? FIGHTER_HALO.opacity.selected
          : glowing
            ? FIGHTER_HALO.opacity.candidate
            : 0,
    shadowForStrokeEnabled: Boolean(glowing),
    listening: false,
  };
};

// Волна фишки: расходится от того же радиуса, что и кольцо; у кандидата фазы — тоньше.
export const fighterPulseConfig = ({ radius, state, neat }) => {
  const tone = fighterTone(state, neat);
  const width = neat ? FIGHTER_WAVE.neat : FIGHTER_WAVE.width;
  const base = radius * FIGHTER_WAVE.base;
  return {
    radius: base,
    stroke: tone,
    strokeWidth: width,
    opacity: 0,
    listening: false,
    pulseRing: true,
    baseRadius: base,
    pulseNear: FIGHTER_WAVE.near,
    pulseFar: FIGHTER_WAVE.far,
    pulseWidth: width,
    pulsePeak: FIGHTER_WAVE.peak,
  };
};

// Волна фишки пачкой: пока одна дорожка — массив ради единой отрисовки в `FighterToken`.
export const fighterPulseLayers = args => [fighterPulseConfig(args)];

// Свечение под фишкой: ровный ореол (отмеченная цель — тёплым тоном рампы, кандидат — акцентом,
// в атаке и защите — тоном фазы, мягче) или контактная тень снизу, если фишка не выделена.
export const fighterShadowConfig = ({ radius, accent, neat, selected, glowTone }) => {
  const body = tokenRadius(radius);
  const room = radius * FIGHTER_SHADOW.room;
  const dropY = body * FIGHTER_SHADOW.drop;
  // у отмеченной цели ореол выходит за фишку совсем немного: мягкое свечение у края портрета
  const reach = selected ? FIGHTER_SHADOW.reach.selected : FIGHTER_SHADOW.reach.plain;
  const glow = accent ? Math.min(body * reach, room) : 0;
  const radiusX = accent ? glow : Math.min(body * FIGHTER_SHADOW.xScale, room);
  const radiusY = accent
    ? glow
    : Math.min(body * FIGHTER_SHADOW.yScale, Math.max(FIGHTER_SHADOW.yMin, room - dropY));
  // плотное кольцо света начинается сразу за фишкой и тает к краю клетки
  const edge = glow > 0 ? body / glow : 0;
  const tone = selected ? FIGHTER_GLOW.selectedTone : (glowTone ?? FIGHTER_GLOW.tone);
  const alpha = selected
    ? FIGHTER_GLOW.selectedAlpha
    : neat
      ? FIGHTER_GLOW.neatAlpha
      : FIGHTER_GLOW.alpha;
  const tail = selected
    ? FIGHTER_GLOW.selectedTail
    : neat
      ? FIGHTER_GLOW.neatTail
      : FIGHTER_GLOW.tail;
  return {
    x: 0,
    y: accent ? 0 : dropY,
    radiusX,
    radiusY,
    fillRadialGradientStartPoint: { x: 0, y: 0 },
    fillRadialGradientEndPoint: { x: 0, y: 0 },
    fillRadialGradientStartRadius: 0,
    fillRadialGradientEndRadius: Math.max(radiusX, radiusY),
    fillRadialGradientColorStops: accent
      ? [
          0,
          `rgba(${tone}, ${alpha})`,
          Math.max(0, edge - FIGHTER_SHADOW.edge.start),
          `rgba(${tone}, ${alpha})`,
          Math.min(FIGHTER_SHADOW.edge.end, edge + FIGHTER_SHADOW.edge.fade),
          `rgba(${tone}, ${tail})`,
          1,
          `rgba(${tone}, 0)`,
        ]
      : [0, FIGHTER_SHADOW.dropFill.solid, 1, FIGHTER_SHADOW.dropFill.clear],
    fillPriority: 'radial-gradient',
    listening: false,
  };
};
