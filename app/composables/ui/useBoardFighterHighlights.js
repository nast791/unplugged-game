/**
 * Вся подсветка ФИШЕК БОЙЦОВ на доске — в одном месте: кольцо-гало, свечение под фишкой и волна.
 * Таблица «триггер → цвет → свечение» — `.docs/highlights.md`.
 *
 * Фишку подсвечивают: `selectedFighterId` (выбор игрока), `pickedFighterIds` (отметка в окне),
 * `framedFighterIds` (рамка фазы), `highlightedFighterIds` (кандидаты фазы и целей). В атаке и защите
 * кандидаты красятся тоном фазы (`neat`: золото `#f2d29a` / циан `#22d3ee`, тонкое кольцо со
 * свечением), у выбора цели эффекта кандидаты красные, а отмеченная цель — золотая, как у атакующего.
 * **Постоянных меток ролей на фишках нет** (решение владельца): кто бьёт и кто защищается, видно в окне
 * битвы. Флаги собирает `fighterStateOf` в `useBoardMap.js`.
 */
import { tokenRadius } from '~/composables/ui/useBoardGeometry.js';
import { FRAME_TONES } from '~/constants/frames.js';

/**
 * Тон кандидата выбора цели эффекта: та же структура, что у ролей боя, но красноватая — от светлого
 * `#f87171` к `#ef4444`. Отмеченная цель в этом же выборе красится золотом атакующего (`FRAME_TONES.active`).
 */
export const EFFECT_TONE = {
  light: '#f87171',
  deep: '#ef4444',
  solid: '#ef4444',
};

/**
 * Обводка выбора — насыщенный градиент в три стопа (решение владельца):
 * светлое золото `#f2d29a` → `--color-accent-bright` `#ff8f60` → красный `#df301c`.
 */
export const SELECTED_GRADIENT = {
  gold: FRAME_TONES.active.solid,
  bright: '#ff8f60',
  red: '#df301c',
};

const selectedRingGradient = radius => ({
  strokeLinearGradientStartPoint: { x: -radius * 0.9, y: -radius * 0.9 },
  strokeLinearGradientEndPoint: { x: radius * 0.9, y: radius * 0.9 },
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

/** Кольцо фишки: обычное, отмеченной цели, «аккуратное» для атаки и защиты (как у отмеченной) и у выбора. */
export const FIGHTER_RING = { width: 5, picked: 7, neat: 3, selected: 3 };

/**
 * Волна фишки: как у клеток, но чуть мельче; у кандидата фазы — тоньше.
 */
export const FIGHTER_WAVE = { near: 2, far: 14, width: 5, peak: 0.3, neat: 4 };

/**
 * Свечение под фишкой: у выбранной и отмеченной — ровный ореол (как у карты, без пульса),
 * у остальных — контактная тень. Отмеченная цель светится светлым золотом (решение владельца),
 * остальные кандидаты — прежним коралловым.
 */
export const FIGHTER_GLOW = {
  tone: '255, 127, 80',
  // у отмеченной цели ореол тёплый, из рампы обводки (accent-bright), и заметный
  selectedTone: '255, 143, 96',
  alpha: 0.9,
  tail: 0.75,
  neatAlpha: 0.62,
  neatTail: 0.46,
  selectedAlpha: 0.6,
  selectedTail: 0.28,
};

// сколько клетки может занять тень фишки: дальше начинается соседняя клетка
const SHADOW_ROOM = 0.93;

/** Тон роли боя: атакующий — светлое золото, защитник — циан (как рамки карт в окне битвы). */
export const fighterRoleTone = state => {
  if (state.attacker) return FRAME_TONES.active.solid;
  if (state.defender) return FRAME_TONES.defense.solid;
  return null;
};

/** Тон кольца и волны: роль боя, выбранный — золото, кандидат вне боя — акцент, в бою — тон фазы. */
export const fighterTone = (state, neat) => {
  if (state.effectSelected) return FRAME_TONES.active.solid;
  if (state.effect) return EFFECT_TONE.solid;
  const role = fighterRoleTone(state);
  if (role) return role;
  if (state.selected) return FRAME_TONES.active.solid;
  if (!(state.framed || state.highlighted || state.picked)) return 'transparent';
  return neat ? neat.tone : 'transparent';
};

/**
 * Кольцо фишки — **всегда вплотную к краю фишки** (`tokenRadius` + половина обводки): и у кандидата фазы,
 * и у отмеченной цели. Раньше кандидат стоял на границе клетки, и вокруг фишки оставался зияющий отступ
 * (замечание владельца: «обводка вокруг фишки героя, а не вокруг клетки»).
 */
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
    ? FRAME_TONES.active
    : effect
      ? EFFECT_TONE
      : state.attacker
        ? FRAME_TONES.active
        : state.defender
          ? FRAME_TONES.defense
          : null;
  const roleRing = ringTone
    ? {
        strokeLinearGradientStartPoint: { x: -ringRadius * 0.9, y: -ringRadius * 0.9 },
        strokeLinearGradientEndPoint: { x: ringRadius * 0.9, y: ringRadius * 0.9 },
        strokeLinearGradientColorStops: [0, ringTone.light, 1, ringTone.deep],
      }
    : null;
  return {
    radius: ringRadius,
    fill: 'transparent',
    opacity: alive ? 1 : 0.35,
    stroke: tone,
    // у выбора обводка градиентная: светлое золото → кирпичный
    ...(selected ? selectedRingGradient(ringRadius) : null),
    ...roleRing,
    strokeWidth: tone === 'transparent' ? 0 : chosen,
    // мягкое свечение вокруг контура: у выбора, роли боя и выбора эффекта — одна структура
    shadowColor: effectSelected
      ? FRAME_TONES.active.solid
      : effect
        ? EFFECT_TONE.solid
        : selected
          ? SELECTED_GRADIENT.bright
          : tone,
    shadowBlur: effect || role ? 14 : selected ? 18 : glowing ? 14 : 0,
    shadowOpacity: effect || role ? 0.8 : selected ? 1 : glowing ? 0.8 : 0,
    shadowForStrokeEnabled: Boolean(glowing),
    listening: false,
  };
};

/** Волна фишки: расходится от того же радиуса, что и кольцо; у кандидата фазы — тоньше. */
export const fighterPulseConfig = ({ radius, state, neat }) => {
  const tone = fighterTone(state, neat);
  const width = neat ? FIGHTER_WAVE.neat : FIGHTER_WAVE.width;
  const base = radius * 0.92;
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

/** Волна фишки пачкой: пока одна дорожка — массив ради единой отрисовки в `FighterToken`. */
export const fighterPulseLayers = args => [fighterPulseConfig(args)];

/**
 * Свечение под фишкой: ровный ореол (отмеченная цель — тёплым тоном рампы, кандидат — акцентом,
 * в атаке и защите — тоном фазы, мягче) или контактная тень снизу, если фишка не выделена.
 * Радиальный градиент — единственный надёжно видимый «мягкий свет»: тень Konva от обводки на канве
 * не читалась (замечание владельца).
 */
export const fighterShadowConfig = ({ radius, accent, neat, selected, glowTone }) => {
  const body = tokenRadius(radius);
  const room = radius * SHADOW_ROOM;
  const dropY = body * 0.42;
  // у отмеченной цели ореол выходит за фишку совсем немного: мягкое свечение у края портрета
  const reach = selected ? 1.2 : 1.18;
  const glow = accent ? Math.min(body * reach, room) : 0;
  const radiusX = accent ? glow : Math.min(body * 1.06, room);
  const radiusY = accent ? glow : Math.min(body * 0.92, Math.max(2, room - dropY));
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
          Math.max(0, edge - 0.02),
          `rgba(${tone}, ${alpha})`,
          Math.min(0.95, edge + 0.16),
          `rgba(${tone}, ${tail})`,
          1,
          `rgba(${tone}, 0)`,
        ]
      : [0, 'rgba(15, 23, 42, 0.55)', 1, 'rgba(15, 23, 42, 0)'],
    fillPriority: 'radial-gradient',
    listening: false,
  };
};
