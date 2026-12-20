import {
  computed,
  getCurrentInstance,
  isRef,
  onBeforeUnmount as onBoardUnmount,
  onMounted,
  reactive,
  ref,
  watch as vueWatch,
} from 'vue';
import { fighterStatuses } from '#shared/constants/statuses.js';
import { nodeAllTerrains, nodeTerrains } from '#shared/helpers/placement.js';
import { useStatuses } from '~/composables/api/statuses.js';
import { useTerrains } from '~/composables/api/terrains.js';
import { frameColorsOf } from '~/composables/game/useGameHelpers.js';
import {
  PLACEMENT,
  SHADOW,
  STROKE,
  avatarDrawBox,
  bendFor,
  cellAtPoint,
  cellPatterns,
  clickTarget,
  curvePoints,
  fieldBounds,
  nodeRadius,
  patternTileConfig,
  placementMarkers,
  placementOngoing,
  sectorDividers,
  sectorWedges,
  shadeColor,
  tileClipFunc,
  tokenFaceRadius,
  tokenInk,
  tokenRadius,
} from '~/composables/ui/useBoardGeometry.js';
import {
  cellAreaRadius as cellAreaRadiusOf,
  cellGlowConfig as cellGlowConfigOf,
  cellGlowLayers as cellGlowLayersOf,
  cellGlowLevel as cellGlowLevelOf,
  cellHitConfig as cellHitConfigOf,
  cellPulseConfig as cellPulseConfigOf,
  cellRingConfig as cellRingConfigOf,
  phaseHighlightOf,
} from '~/composables/ui/useBoardCellHighlights.js';
import {
  fighterHaloConfig as fighterHaloConfigOf,
  fighterPulseConfig as fighterPulseConfigOf,
  fighterPulseLayers as fighterPulseLayersOf,
  fighterShadowConfig as fighterShadowConfigOf,
} from '~/composables/ui/useBoardFighterHighlights.js';
import { HEART_ART, HEART_PLACE } from '~/constants/heart.js';
import {
  TOKEN_ART,
  TOKEN_AVATAR_BOTTOM,
  TOKEN_AVATAR_BOTTOM_OVERRIDES,
  TOKEN_FIELD,
  TOKEN_FIELD_LIFT,
  TOKEN_RIM_INNER,
  TOKEN_TOP_PATCH,
} from '~/constants/token.js';

// земли клетки: постоянные, затем временные (дополнительный кусок до конца хода)
const terrainsOf = node => nodeAllTerrains(node);
const permanentCountOf = node => nodeTerrains(node).length;

const read = value => (isRef(value) ? value.value : value);

// Ширина оправы на картинке статуса — доля диаметра: по ней считаются диаметр вставки и её место на фишке.
const STATUS_BEZEL_SCALE = 0.075;

export const useBoardMap = source => {
  const { colorOf, nameOf, tileOf, palette } = useTerrains();
  const { statusOf: statusInfo, palette: statusesPalette } = useStatuses();
  const nodes = computed(() => {
    const map = read(source.map);
    return Array.isArray(map?.nodes) ? map.nodes : [];
  });
  const nodeSize = computed(() => Number(read(source.map)?.settings?.nodeSize) || 72);
  const radius = computed(() => nodeRadius(nodeSize.value));
  const tileImages = ref({});
  // картинки плашек статусов: грузятся один раз, как плитки земель
  const statusImages = ref({});
  // сердце здоровья — тоже картинка, грузится вместе с плитками
  const heartImage = ref(null);
  // основа фишки бойца — металлическая картинка, грузится вместе с плитками
  const tokenArt = ref(null);
  // перекрашенная в цвет команды основа: одна на цвет, рисуется по запросу
  const tokenTints = new Map();

  const highlightedCells = computed(
    () => new Set((read(source.highlightedCellIds) || []).map(id => String(id))),
  );
  const isHighlighted = node => highlightedCells.value.has(String(node.id));

  const highlightedFighters = computed(
    () => new Set((read(source.highlightedFighterIds) || []).map(id => String(id))),
  );
  const framedFighters = computed(
    () => new Set((read(source.framedFighterIds) || []).map(id => String(id))),
  );
  const pickedFighters = computed(
    () => new Set((read(source.pickedFighterIds) || []).map(id => String(id))),
  );

  const battleMarks = computed(() => {
    const roles = read(source.battleRoles) ?? {};
    return {
      attacker: roles.attackerFighterId == null ? null : String(roles.attackerFighterId),
      defender: roles.defenderFighterId == null ? null : String(roles.defenderFighterId),
    };
  });

  // Окно открыто умением героя: клетки под кандидатами подсвечиваются как обычный выбор.
  const skillWindow = computed(() => read(source.skillWindow) === true);

  // Клетки под бойцами из набора: и окно умения, и бой подсвечивают КЛЕТКИ, а не сами фишки
  const cellsOfFighters = ids => {
    const cells = new Set();
    if (!ids.size) return cells;

    for (const player of read(source.players) || []) {
      for (const fighter of player.fighters || []) {
        if (!ids.has(String(fighter.id))) continue;
        if (fighter.currentPosition == null) continue;
        cells.add(String(fighter.currentPosition));
      }
    }

    return cells;
  };

  // кандидаты умения подсвечивают КЛЕТКИ, где стоят: сами фишки остаются без колец (m01938)
  const skillFighterCells = computed(() => {
    if (!skillWindow.value) return new Set();
    const marked = pickedFighters.value.size ? pickedFighters.value : highlightedFighters.value;
    return cellsOfFighters(marked);
  });

  // Тон и стиль подсветки по фазе — таблица `PHASE_HIGHLIGHT` в `useBoardCellHighlights.js`
  const phaseHighlight = () => phaseHighlightOf(read(source.phase));

  // Выбор цели эффекта: окно умения или любой выбор бойца вне фаз атаки/защиты (после боя в том числе)
  const effectPick = computed(
    () => skillWindow.value || (read(source.pickFighters) === true && !phaseHighlight()),
  );

  /**
   * В атаке и защите подсвечиваются клетки под кандидатами, а не фишки (решение владельца):
   * у бойцов в бою своих колец и волн нет.
   */
  const phaseFighterCells = computed(() => {
    if (!phaseHighlight()) return new Set();
    return cellsOfFighters(new Set([...highlightedFighters.value, ...framedFighters.value]));
  });

  const phaseTone = () => phaseHighlight()?.tone ?? PLACEMENT.free;

  const placementCells = computed(() => {
    const cells = new Map();
    for (const cell of read(source.placementCells) || []) {
      if (cell?.id != null) cells.set(String(cell.id), cell.occupied === true);
    }
    return cells;
  });

  const inPlacement = computed(() => placementCells.value.size > 0);
  const isPlacementCell = node => placementCells.value.has(String(node.id));
  const isBusyCell = node => placementCells.value.get(String(node.id)) === true;

  /**
   * Открыто окно перемещения (`partyState.movement`) — оно живёт внутри фазы хода, поэтому `phase`
   * тут не помогает. Клетка, на которой стоит выбранный боец, **не подсвечивается**: подсветка зовёт
   * только туда, куда можно уйти (замечание владельца), а стоящая под ногами клетка ничего не значит.
   */
  const movementOpen = computed(() => read(source.movementOpen) === true);

  const standingCellId = computed(() => {
    const id = read(source.selectedFighterId);
    if (id == null) return null;
    for (const player of read(source.players) || []) {
      for (const fighter of player.fighters || []) {
        if (String(fighter.id) !== String(id)) continue;
        return fighter.currentPosition == null ? null : String(fighter.currentPosition);
      }
    }
    return null;
  });

  // подсветка фазы — это всегда ожидание клика по клетке: кольцо живёт на тех же клетках, где и в расстановке
  const activeCells = computed(() => {
    const ids = new Set(highlightedCells.value);
    for (const id of placementCells.value.keys()) ids.add(id);
    for (const id of skillFighterCells.value) ids.add(id);
    for (const id of phaseFighterCells.value) ids.add(id);
    // в перемещении клетка под самим бойцом не горит — только цели шага
    if (movementOpen.value && standingCellId.value != null) ids.delete(standingCellId.value);
    return ids;
  });
  const isActiveCell = node => activeCells.value.has(String(node.id));

  // выбор бойца (бой, окно цели) — фаза просит клик по бойцу, а не по клетке
  const pickFighters = computed(() => read(source.pickFighters) === true);
  const pickFighterIds = computed(() =>
    pickFighters.value ? new Set(highlightedFighters.value) : new Set(),
  );
  // Рамка фазы и окно выбора бойца мигают так же, как клетки для перехода: волна по краю клетки.
  // Ролей боя на доске нет — кто бьёт и кто защищается, видно в окне битвы; поэтому роли не пульсируют.
  // Отмеченная цель не пульсирует: у неё ровное свечение, как у карты (решение владельца).
  const isPulsingFighter = token => {
    const id = String(token.fighter.id);
    if (String(read(source.selectedFighterId)) === id) return false;
    // выбор цели эффекта — как роль боя: ровное кольцо со свечением, без волны
    if (effectPick.value && (highlightedFighters.value.has(id) || pickedFighters.value.has(id))) {
      return false;
    }
    if (pickFighterIds.value.has(id)) return true;
    return highlightedFighters.value.has(id) || framedFighters.value.has(id);
  };

  const pulsingCells = computed(() => {
    const ids = new Set();
    for (const id of activeCells.value) {
      if (placementCells.value.get(id) !== true) ids.add(id);
    }
    return ids;
  });
  const isPulsingCell = node => pulsingCells.value.has(String(node.id));

  const dropCellId = ref(null);
  const setDropCell = id => {
    dropCellId.value = id == null ? null : id;
  };
  const isDropCell = node =>
    dropCellId.value != null && String(dropCellId.value) === String(node.id);

  /** Пульс нужен там, где игроку предстоит выбор: клетки-кандидаты и бойцы окна цели. */
  const pulseActive = computed(
    () =>
      dropCellId.value != null ||
      pulsingCells.value.size > 0 ||
      pickFighterIds.value.size > 0 ||
      highlightedFighters.value.size > 0 ||
      framedFighters.value.size > 0,
  );

  const pulse = ref(0);
  let pulseFrame = null;

  const stopPulse = () => {
    if (pulseFrame == null) return;
    cancelAnimationFrame(pulseFrame);
    pulseFrame = null;
    pulse.value = 0;
  };

  const stepPulse = () => {
    pulse.value = (Math.sin(Date.now() / 240) + 1) / 2;
    pulseFrame = requestAnimationFrame(stepPulse);
  };

  const startPulse = () => {
    if (pulseFrame != null) return;
    pulseFrame = requestAnimationFrame(stepPulse);
  };

  vueWatch(pulseActive, wanted => (wanted ? startPulse() : stopPulse()));

  if (getCurrentInstance()) onBoardUnmount(stopPulse);

  const setPulse = value => {
    pulse.value = Math.max(0, Math.min(1, Number(value) || 0));
  };

  const nodeById = computed(() => {
    const map = new Map();
    for (const node of nodes.value) map.set(String(node.id), node);
    return map;
  });

  const bounds = computed(() =>
    fieldBounds(nodes.value, radius.value, {
      showMarkers: placementOngoing(read(source.players)),
    }),
  );

  const startMarkersOf = computed(() =>
    placementMarkers(nodes.value, radius.value, read(source.players)),
  );

  const startMarkerOf = node =>
    startMarkersOf.value.find(marker => marker.id === String(node.id)) ?? null;

  const startMarkerNodes = computed(() => nodes.value.filter(node => startMarkerOf(node)));

  // Ключ статики: по нему доска заново собирает кэш слоя. Подсветка, выбор и фишки сюда не входят —
  // они живут в своих слоях, иначе кэш сбрасывался бы на каждый клик. Палитра, загруженные плитки
  // и тон обводок входят: картинки и цвета приходят с сервера уже после первого кадра, а смена фона
  // перекрашивает линии — без них кэш остался бы прежним.
  const boardKey = computed(() => {
    const cells = nodes.value.map(
      node => `${node.id}@${node.x},${node.y}:${terrainsOf(node).join('+')}`,
    );
    const markers = startMarkersOf.value.map(marker => marker.id).join(',');
    return `${radius.value}|${cells.join('|')}|${markers}|${Object.keys(tileImages.value).length}|${Object.keys(palette.data.value ?? {}).length}|${STROKE.edgeColor}`;
  });

  const nodeStroke = () => ({ color: STROKE.edgeColor, width: STROKE.cell });

  const nodeCircleConfig = node => {
    const stroke = nodeStroke(node);
    return {
      radius: radius.value,
      // палитра ещё не пришла — клетка залита тоном линий-соединителей, поле не пустует
      fill: colorOf(terrainsOf(node)[0]) ?? STROKE.edgeLineColor,
      opacity: 1,
      stroke: stroke.color,
      strokeWidth: stroke.width,
      ...SHADOW.cell,
    };
  };

  const nodeOutlineConfig = node => {
    const stroke = nodeStroke(node);
    return {
      radius: radius.value,
      fill: undefined,
      opacity: 1,
      stroke: stroke.color,
      strokeWidth: stroke.width,
      listening: false,
    };
  };

  // Подсветка клеток целиком живёт в `useBoardCellHighlights.js` — здесь только выбор клетки и флаги
  const cellGlowLevel = node =>
    cellGlowLevelOf({
      busy: isBusyCell(node),
      highlighted: isHighlighted(node),
    });

  const cellGlowConfig = node =>
    cellGlowConfigOf({
      radius: radius.value,
      tone: phaseTone(),
      neat: phaseHighlight(),
      level: cellGlowLevel(node),
    });

  // гало — два слоя одним градиентом: плотное кольцо у клетки и широкое полупрозрачное снаружи
  const cellGlowLayers = node =>
    cellGlowLayersOf({
      radius: radius.value,
      tone: phaseTone(),
      neat: phaseHighlight(),
      level: cellGlowLevel(node),
    });

  const cellPulseConfig = node =>
    cellPulseConfigOf({
      radius: radius.value,
      tone: phaseTone(),
      neat: phaseHighlight(),
      drop: isDropCell(node),
    });

  /** Область клетки: кружок плюс кольцо-кандидат и свечение, которые рисуются снаружи. */
  const cellAreaRadius = () => cellAreaRadiusOf(radius.value);

  const cellHitConfig = () => cellHitConfigOf(radius.value);

  const cellRingConfig = node =>
    cellRingConfigOf({
      radius: radius.value,
      tone: phaseTone(),
      busy: isBusyCell(node),
      neat: phaseHighlight(),
    });

  /** Подсветка одной клетки: гало (два слоя градиента) и кольцо активной плюс волна под курсором. */
  const highlightOf = node => {
    const active = isActiveCell(node);
    const pulse = isDropCell(node) || isPulsingCell(node);
    if (!active && !pulse) return null;
    const glow = active ? cellGlowLayers(node) : null;
    const ring = active ? cellRingConfig(node) : null;
    const pulseConfig = pulse ? cellPulseConfig(node) : null;
    // занятая в расстановке клетка не обводится ничем: ни кольца, ни гало, ни волны
    if (!glow?.length && !ring && !pulseConfig) return null;
    return { glow, ring, pulse: pulseConfig };
  };

  const highlightNodes = computed(() =>
    nodes.value.filter(node => isActiveCell(node) || isDropCell(node) || isPulsingCell(node)),
  );

  // временная земля — отдельный сектор с золотой каймой: видно, что это добавка, а не земля клетки
  const sectorsOf = node => {
    const permanent = permanentCountOf(node);
    return sectorWedges(terrainsOf(node), colorOf).map((sector, index) => ({
      ...sector,
      temporary: index >= permanent,
    }));
  };
  const dividersOf = node => sectorDividers(terrainsOf(node), radius.value);
  const sectorConfig = sector => ({
    radius: radius.value,
    angle: sector.angle,
    rotation: sector.rotation,
    fill: sector.color,
    ...(sector.temporary
      ? {
          stroke: '#F7C846',
          strokeWidth: 2,
          shadowColor: '#F7C846',
          shadowBlur: 6,
          shadowOpacity: 0.55,
        }
      : {}),
    listening: false,
  });

  // дуга-метка поверх временного сектора: пунктирный обод показывает, что земля исчезнет в конце хода
  const temporaryMarksOf = node => {
    const cellRadius = radius.value;
    return sectorsOf(node)
      .filter(sector => sector.temporary)
      .map(sector => ({
        x: 0,
        y: 0,
        innerRadius: cellRadius * 0.7,
        outerRadius: cellRadius - STROKE.cell * 0.5,
        angle: sector.angle,
        rotation: sector.rotation,
        fill: 'rgba(247, 200, 70, 0.14)',
        stroke: '#F7C846',
        strokeWidth: 2,
        dash: [5, 4],
        listening: false,
      }));
  };

  /**
   * Земли, которые стоят на этом поле: плитки грузим только их, а не всю палитру. Земля может
   * появиться и по ходу партии (лава Ифрита) — её картинка догружается тем же путём.
   */
  const boardTerrains = computed(() => {
    const ids = new Set();
    for (const node of nodes.value)
      for (const terrain of terrainsOf(node)) ids.add(String(terrain));
    return ids;
  });

  const loadTile = terrain => {
    if (tileImages.value[terrain]) return;
    const tile = tileOf(terrain);
    if (!tile?.url) return;
    const image = new Image();
    image.onload = () => {
      tileImages.value = { ...tileImages.value, [terrain]: image };
    };
    image.src = tile.url;
  };

  // палитра с сервера и карта приходят по отдельности: догружаем то, что появилось после первого кадра
  vueWatch([boardTerrains, () => palette.data.value], () => {
    for (const terrain of boardTerrains.value) loadTile(terrain);
  });

  const loadStatusArt = status => {
    if (!status?.art || statusImages.value[String(status.id)]) return;
    const image = new Image();
    image.onload = () => {
      statusImages.value = { ...statusImages.value, [String(status.id)]: image };
    };
    image.src = status.art;
  };

  const loadStatusArts = () => {
    for (const status of Object.values(statusesPalette.data.value ?? {})) loadStatusArt(status);
  };

  // палитра статусов приходит отдельным запросом и может опоздать к первому кадру
  vueWatch(() => statusesPalette.data.value, loadStatusArts);

  onMounted(() => {
    if (pulseActive.value) startPulse();
    for (const terrain of boardTerrains.value) loadTile(terrain);
    loadStatusArts();
    const heart = new Image();
    heart.onload = () => {
      heartImage.value = heart;
    };
    heart.src = HEART_ART;
    const base = new Image();
    base.onload = () => {
      tokenArt.value = base;
    };
    base.src = TOKEN_ART;
  });

  const patternsOf = node =>
    cellPatterns(terrainsOf(node), radius.value).map(pattern => {
      const spec = tileOf(pattern.terrain);
      const image = tileImages.value[pattern.terrain] ?? null;
      if (!spec || !image) return { ...pattern, tile: null };
      return {
        ...pattern,
        tile: patternTileConfig(radius.value, image),
        clipFunc: tileClipFunc(pattern.start, pattern.end, radius.value),
      };
    });

  /**
   * Клетка целиком — все её слои одной пачкой для молекулы `BoardCell`. Порядок отрисовки живёт здесь,
   * а не в разметке доски: база → сектора → текстуры → блик → разделители → обводка → метки.
   */
  const cellConfigsOf = node => {
    const sectors = sectorsOf(node);
    const multiSector = sectors.length > 0;

    return {
      id: node.id,
      x: Number(node.x) || 0,
      y: Number(node.y) || 0,
      hit: cellHitConfig(),
      circle: nodeCircleConfig(node),
      sectors: sectors.map(sector => sectorConfig(sector)),
      patterns: patternsOf(node),
      dividers: multiSector ? dividersOf(node) : [],
      outline: multiSector ? nodeOutlineConfig(node) : null,
      marks: temporaryMarksOf(node),
    };
  };

  const edgeLines = computed(() => {
    const seen = new Set();
    const lines = [];
    for (const node of nodes.value) {
      for (const raw of node.neighbors || []) {
        const a = String(node.id);
        const b = String(raw);
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const other = nodeById.value.get(b);
        if (!other) continue;
        lines.push({
          points: curvePoints(node, other, radius.value, bendFor(node, other)),
          bezier: true,
          // переходы — без прозрачности: связь между клетками должна читаться, а не просвечивать
          stroke: STROKE.edgeLineColor,
          strokeWidth: STROKE.edge,
          lineCap: 'round',
          ...SHADOW.edge,
          listening: false,
        });
      }
    }
    return lines;
  });

  const frameColors = computed(() => frameColorsOf(read(source.players) || []));

  const placedFighters = computed(() => {
    const viewer = String(read(source.viewerId) ?? '');
    const list = [];
    for (const player of read(source.players) || []) {
      const inPlacement = String(read(source.phase) ?? '') === 'gameStart';
      const own = String(player.id) === viewer;
      if (inPlacement && !own) continue;

      for (const fighter of player.fighters || []) {
        if (fighter.currentPosition == null) continue;
        const node = nodeById.value.get(String(fighter.currentPosition));
        if (!node) continue;
        list.push({
          playerId: String(player.id),
          color: frameColors.value.get(String(player.id)) || player.color || '#141414',
          fighter,
          x: node.x,
          y: node.y,
        });
      }
    }

    const groups = new Map();
    for (const token of list) {
      const key = String(token.fighter.currentPosition);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(token);
    }

    // Кто сейчас идёт: в пошаговом проходе боец стоит на клетке вместе с другим, и его токен должен
    // «парить» над стоящим, а не спорить с ним за центр клетки (m02680).
    const moving = new Set((read(source.movingFighterIds) || []).map(id => String(id)));
    const HOVER = Math.max(6, radius.value * 0.45);

    const placed = [];
    for (const group of groups.values()) {
      if (group.length === 1) {
        placed.push(group[0]);
        continue;
      }

      const moverIndex = group.findIndex(token => moving.has(String(token.fighter.id)));
      if (moverIndex < 0) {
        group.forEach((token, index) => {
          const shift = (index - (group.length - 1) / 2) * 16;
          placed.push({ ...token, x: token.x + shift, y: token.y - shift });
        });
        continue;
      }

      // идущий — сверху (позже в списке значит выше по слою), стоящий — внизу на своём месте
      const resting = group.filter((_, index) => index !== moverIndex);
      const mover = group[moverIndex];
      for (const token of resting) placed.push(token);
      placed.push({ ...mover, x: mover.x + HOVER * 0.25, y: mover.y - HOVER });
    }
    return placed;
  });

  // Портрет фишки грузится один раз на URL и режется по непрозрачному краю: в кружок влезает только фигура.
  const avatars = reactive(new Map());

  const avatarOf = token => avatars.get(String(token.fighter.image || '')) || null;

  const contentOf = picture => {
    const side = 128;
    const canvas = document.createElement('canvas');
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(picture, 0, 0, side, side);
    const { data } = ctx.getImageData(0, 0, side, side);
    let left = side;
    let top = side;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < side; y += 1) {
      for (let x = 0; x < side; x += 1) {
        if (data[(y * side + x) * 4 + 3] <= 16) continue;
        if (x < left) left = x;
        if (y < top) top = y;
        if (x > right) right = x;
        if (y > bottom) bottom = y;
      }
    }
    if (right < left || bottom < top) return null;
    const k = (picture.naturalWidth || side) / side;
    return {
      x: left * k,
      y: top * k,
      width: (right - left + 1) * k,
      height: (bottom - top + 1) * k,
    };
  };

  const loadAvatars = () => {
    const urls = new Set(placedFighters.value.map(token => token.fighter.image).filter(Boolean));
    for (const url of urls) {
      if (avatars.has(url)) continue;
      const picture = new Image();
      picture.onload = () => avatars.set(url, { picture, content: contentOf(picture) });
      picture.src = url;
    }
  };

  vueWatch(
    () => placedFighters.value.map(token => token.fighter.image || '').join('|'),
    loadAvatars,
    {
      immediate: true,
    },
  );

  // Портрет: ниже порога низ держится внутри чёрного круга (начала серебряной части), выше — может
  // выходить до внешнего круга фишки — так уши, пряди и клюв остаются видны.
  const fighterAvatarClip = token => {
    const outerR = tokenRadius(radius.value);
    const innerR = outerR * TOKEN_RIM_INNER;
    const override =
      TOKEN_AVATAR_BOTTOM_OVERRIDES[String(token?.fighter?.id ?? '')] ?? {};
    const leftY = outerR * (override.left ?? TOKEN_AVATAR_BOTTOM);
    const rightY = outerR * (override.right ?? TOKEN_AVATAR_BOTTOM);
    const outerX = y => Math.sqrt(Math.max(0, outerR * outerR - y * y));
    const innerX = y => Math.sqrt(Math.max(0, innerR * innerR - y * y));
    const leftOuterAngle = Math.atan2(leftY, outerX(leftY));
    const rightOuterAngle = Math.atan2(rightY, outerX(rightY));
    const leftInnerAngle = Math.atan2(leftY, innerX(leftY));
    const rightInnerAngle = Math.atan2(rightY, innerX(rightY));
    return ctx => {
      ctx.beginPath();
      ctx.arc(0, 0, outerR, Math.PI - leftOuterAngle, Math.PI * 2 + rightOuterAngle, false);
      ctx.lineTo(innerX(rightY), rightY);
      ctx.arc(0, 0, innerR, rightInnerAngle, Math.PI - leftInnerAngle, false);
      ctx.lineTo(-outerX(leftY), leftY);
      ctx.closePath();
    };
  };

  const fighterAvatarConfig = token => {
    const avatar = avatarOf(token);
    return {
      image: avatar?.picture || null,
      ...avatarDrawBox(tokenFaceRadius(radius.value), avatar?.picture, avatar?.content),
      listening: false,
    };
  };

  // Выбор игрока и отмеченная цель умения не спорят: роль в битве гасит акцент, чтобы выбор не мигал на бойце
  const isAccentSelected = token => {
    const id = String(token.fighter.id);
    const fighting = battleMarks.value.attacker === id || battleMarks.value.defender === id;
    if (fighting) return false;
    if (String(read(source.selectedFighterId)) === id) return true;
    // в перемещении подсвечиваются клетки, а не фишки: ореол получает только кликнутый боец
    if (movementOpen.value) return false;
    if (highlightedFighters.value.has(id)) {
      return !skillWindow.value || pickedFighters.value.has(id);
    }
    return skillWindow.value && pickedFighters.value.has(id);
  };

  /**
   * Флаги фишки для подсветки: кого обвела фаза, кого отметили, кто подсвечен фазой, кто выбран.
   * Роли боя (`attacker`/`defender`) остаются только для непрозрачности: своих колец у них нет —
   * цвета и толщины живут в `useBoardFighterHighlights.js`. **В перемещении фишки не подсвечиваются**
   * (решение владельца): горят только клетки-цели, а кликнутая фишка становится отмеченной целью.
   */
  const fighterStateOf = token => {
    const id = String(token.fighter.id);
    const attacker = battleMarks.value.attacker === id;
    const defender = battleMarks.value.defender === id;
    const marked = attacker || defender;
    const picked = pickedFighters.value.has(id);
    const selected = String(read(source.selectedFighterId)) === id;
    return {
      attacker,
      defender,
      marked,
      // выбор цели эффекта: красное кольцо как роль боя, но своим тоном
      effect:
        effectPick.value && (highlightedFighters.value.has(id) || pickedFighters.value.has(id)),
      // клик по фишке: выбранный боец светится новым золотом, а не коралловым акцентом
      selected,
      // выбор виден тонким градиентным кольцом по краю фишки — в любой фазе
      selectedRing: selected,
      framed: framedFighters.value.has(id),
      candidate: skillWindow.value && highlightedFighters.value.has(id),
      highlighted:
        !movementOpen.value &&
        !attacker &&
        !defender &&
        !skillWindow.value &&
        highlightedFighters.value.has(id),
      picked,
      accent: isAccentSelected(token),
    };
  };

  const fighterHaloConfig = token =>
    fighterHaloConfigOf({
      radius: radius.value,
      state: fighterStateOf(token),
      neat: phaseHighlight(),
    });

  const fighterPulseConfig = token =>
    fighterPulseConfigOf({
      radius: radius.value,
      state: fighterStateOf(token),
      neat: phaseHighlight(),
    });

  // у отмеченной цели одна волна: статичного свечения и двойных дорожек нет
  const fighterPulseLayers = token =>
    fighterPulseLayersOf({
      radius: radius.value,
      state: fighterStateOf(token),
      neat: phaseHighlight(),
    });

  // Пока металлической основы нет, поле фишки — тёмный диск с тем же объёмом: светлее сверху,
  // к низу в тень; цвет команды живёт только тонкой рамкой.
  const fighterShades = color => ({
    high: shadeColor(color, 0.62),
    light: shadeColor(color, 0.12),
    base: color,
    deep: shadeColor(color, -0.68),
  });

  // Тень под фишкой: мягкое пятно снизу, чтобы фишка стояла на поле, а не лежала на нём.
  // У выбранной фишки это ровное свечение вокруг — со всех сторон одинаково, без перекоса вниз.
  // Цвета и мягкость ореола — в `useBoardFighterHighlights.js`.
  const fighterShadowConfig = token => {
    const state = fighterStateOf(token);
    const accent = state.accent && !state.effect;
    // обычную контактную тень с металлической основой даёт сама картинка; отдельное пятно
    // остаётся только для свечения выделения
    if (tokenArt.value && !accent) return null;
    return fighterShadowConfigOf({
      radius: radius.value,
      // мягкое свечение под фишкой: у отмеченной цели — заметный тёплый ореол, у выбора эффекта
      // его заменяет красное кольцо со свечением, как у роли боя
      accent,
      neat: phaseHighlight(),
      selected: state.selected,
      glowTone: phaseHighlight()?.glow,
    });
  };

  // Кромка выпуклая: чем дальше от точки света в верхнем левом углу, тем темнее — круг читается куполом.
  const fighterBodyConfig = () => {
    const body = tokenRadius(radius.value);
    const shades = fighterShades(TOKEN_FIELD);
    return {
      radius: body,
      fillRadialGradientStartPoint: { x: -body * 0.3, y: -body * 0.38 },
      fillRadialGradientEndPoint: { x: -body * 0.3, y: -body * 0.38 },
      fillRadialGradientStartRadius: 0,
      fillRadialGradientEndRadius: body * 1.62,
      fillRadialGradientColorStops: [
        0,
        shades.high,
        0.34,
        shades.light,
        0.66,
        shades.base,
        1,
        shades.deep,
      ],
      fillPriority: 'radial-gradient',
    };
  };

  // Серебристый ободок основы перекрашивается в цвет команды (blend `multiply`), светотень и альфа
  // картинки остаются; результат кэшируется на цвет.
  const tintedTokenArt = color => {
    const image = tokenArt.value;
    if (!image) return null;
    const key = String(color || '');
    if (!key) return image;
    const cached = tokenTints.get(key);
    if (cached) return cached;

    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return image;
    ctx.drawImage(image, 0, 0);

    const centerX = width / 2;
    const centerY = height / 2;
    const outer = Math.min(width, height) / 2;
    const inner = outer * TOKEN_RIM_INNER;
    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, outer, 0, Math.PI * 2, false);
    ctx.arc(centerX, centerY, inner, 0, Math.PI * 2, true);
    ctx.clip();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = key;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // тёмная дуга сверху ободка: берём цвет соседних кусков на том же радиусе чуть в стороне от края
    const from = ((TOKEN_TOP_PATCH.angle - TOKEN_TOP_PATCH.spread) * Math.PI) / 180;
    const to = ((TOKEN_TOP_PATCH.angle + TOKEN_TOP_PATCH.spread) * Math.PI) / 180;
    const gap = (TOKEN_TOP_PATCH.gap * Math.PI) / 180;
    const leftCos = Math.cos(from - gap);
    const leftSin = Math.sin(from - gap);
    const rightCos = Math.cos(to + gap);
    const rightSin = Math.sin(to + gap);
    const patchInner = outer * TOKEN_TOP_PATCH.inner;
    const patchOuter = outer * TOKEN_TOP_PATCH.outer;
    const spread = (TOKEN_TOP_PATCH.spread * Math.PI) / 180;
    const halfWidth = patchOuter * Math.sin(spread);
    const top = Math.max(0, Math.floor(centerY - patchOuter));
    const bottom = Math.min(height - 1, Math.ceil(centerY - patchInner * Math.cos(spread)));
    const left = Math.max(0, Math.floor(centerX - halfWidth));
    const right = Math.min(width - 1, Math.ceil(centerX + halfWidth));
    const imageData = ctx.getImageData(0, 0, width, height);
    const source = new Uint8ClampedArray(imageData.data);
    const pixels = imageData.data;
    for (let y = top; y <= bottom; y += 1) {
      const dy = y + 0.5 - centerY;
      for (let x = left; x <= right; x += 1) {
        const dx = x + 0.5 - centerX;
        const r = Math.hypot(dx, dy);
        if (r < patchInner || r > patchOuter) continue;
        const angle = Math.atan2(dy, dx);
        if (angle < from || angle > to) continue;

        const progress = (angle - from) / (to - from);
        const lx = Math.round(centerX + r * leftCos);
        const ly = Math.round(centerY + r * leftSin);
        const rx = Math.round(centerX + r * rightCos);
        const ry = Math.round(centerY + r * rightSin);
        if (lx < 0 || ly < 0 || lx >= width || ly >= height) continue;
        if (rx < 0 || ry < 0 || rx >= width || ry >= height) continue;

        const li = (ly * width + lx) * 4;
        const ri = (ry * width + rx) * 4;
        const pi = (y * width + x) * 4;
        pixels[pi] = source[li] + (source[ri] - source[li]) * progress;
        pixels[pi + 1] = source[li + 1] + (source[ri + 1] - source[li + 1]) * progress;
        pixels[pi + 2] = source[li + 2] + (source[ri + 2] - source[li + 2]) * progress;
      }
    }
    ctx.putImageData(imageData, 0, 0);

    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(image, 0, 0);
    tokenTints.set(key, canvas);
    return canvas;
  };

  // Основа фишки — присланная металлическая картинка (webp с альфой), перекрашенная в цвет команды:
  // вписывается в круг фишки, её чёрное поле остаётся фоном под портретом.
  const fighterArtConfig = image => {
    if (!image) return null;
    const body = tokenRadius(radius.value);
    return {
      x: -body,
      y: -body,
      width: body * 2,
      height: body * 2,
      image,
      // тень только от внешнего контура металлической основы — на поле, не на портрете
      shadowColor: 'rgba(0, 0, 0, 0.75)',
      shadowBlur: body * 0.1,
      shadowOffsetY: body * 0.05,
      listening: false,
    };
  };

  // Чёрное поле под портретом светлее: добавляем цвет поверх основы, чтобы тёмные волосы
  // не сливались с фоном.
  const fighterFieldLightConfig = () => ({
    radius: tokenRadius(radius.value) * TOKEN_RIM_INNER,
    fill: TOKEN_FIELD_LIFT,
    globalCompositeOperation: 'lighter',
    listening: false,
  });

  const fighterLabelConfig = token => {
    const face = tokenFaceRadius(radius.value);
    const fontSize = Math.max(8, Math.round(face * 1.1));
    return {
      text: String(token.fighter.name || token.fighter.id).slice(0, 1),
      fontSize,
      fontStyle: 'bold',
      fill: tokenInk(TOKEN_FIELD),
      width: face * 2,
      align: 'center',
      x: -face,
      y: -Math.round(fontSize * 0.52),
      listening: false,
    };
  };

  // Здоровье — объёмное сердце-камень, как у гекса героя, торчащее из-под фишки вправо-вниз.
  const hpHeartOf = () => {
    const body = tokenRadius(radius.value);
    const reach = body * HEART_PLACE.reach;
    const size = Math.max(13, body * HEART_PLACE.size);
    return { x: reach, y: reach, size };
  };

  /**
   * Сердце здоровья: картинка с тенью (без неё камень читается наклейкой) и число поверх. Пока файл
   * не загрузился, рисуется только число — подменять сердце другой фигурой нельзя.
   */
  const fighterHpHeart = token => {
    const { x, y, size } = hpHeartOf();
    const image = heartImage.value;

    return {
      anchor: { x, y, size },
      image: image
        ? {
            x: x - size / 2,
            y: y - size / 2,
            width: size,
            height: size,
            image,
            shadowColor: 'rgba(0, 0, 0, 0.55)',
            shadowBlur: Math.max(2, size * 0.2),
            shadowOffsetY: Math.max(1, size * 0.06),
            listening: false,
          }
        : null,
      label: fighterHpLabelConfig(token),
    };
  };

  const fighterHpLabelConfig = token => {
    const { x, y, size } = hpHeartOf();
    const fontSize = Math.max(7, Math.round(size * 0.5));
    const height = Math.round(fontSize * 1.6);
    return {
      text: String(Number(token.fighter.currentHp ?? 0)),
      x: x - size / 2,
      y: y + size * HEART_PLACE.labelOffsetY - height / 2,
      width: size,
      height,
      align: 'center',
      verticalAlign: 'middle',
      fontSize,
      fontStyle: 'bold',
      fill: '#ffffff',
      shadowColor: 'rgba(0, 0, 0, 0.55)',
      shadowBlur: 2,
      listening: false,
    };
  };

  const fighterTipAnchorConfig = token => ({
    x: token.x,
    y: token.y - tokenRadius(radius.value) - 12,
    listening: false,
  });
  const fighterTipTagConfig = () => ({
    fill: '#15151a',
    stroke: 'rgba(255, 255, 255, 0.16)',
    strokeWidth: 1,
    cornerRadius: 6,
    pointerDirection: 'down',
    pointerWidth: 14,
    pointerHeight: 8,
    shadowColor: 'rgba(0, 0, 0, 0.5)',
    shadowBlur: 10,
    shadowOpacity: 0.5,
    listening: false,
  });

  const fighterTipTextConfig = token => {
    const hp = Math.max(0, Number(token.fighter.currentHp ?? 0));
    const maxHp = Math.max(hp, Number(token.fighter.startHp ?? hp));
    const stats = `Здоровье ${hp}/${maxHp} · Удар ${Number(token.fighter.attackRange ?? 1)}`;
    return {
      text: `${token.fighter.name || token.fighter.id}\n${stats} · Шаг ${Number(token.fighter.move ?? 0)}`,
      fontSize: 12,
      lineHeight: 1.35,
      padding: 9,
      fill: '#f5f5f7',
      listening: false,
    };
  };

  const statusOuterOf = size => size / 2 + Math.max(1.5, size * STATUS_BEZEL_SCALE);

  // тень вешает канва: без неё вставка читается наклейкой, а не выпуклостью на столе
  const statusArtConfig = (art, id, x, y, size) => {
    const image = statusImages.value[String(id)];
    if (!art || !image) return null;
    const diameter = statusOuterOf(size) * 2;

    return {
      x: x - diameter / 2,
      y: y - diameter / 2,
      width: diameter,
      height: diameter,
      image,
      shadowColor: 'rgba(0, 0, 0, 0.55)',
      shadowBlur: Math.max(2, size * 0.28),
      shadowOffsetX: 0,
      shadowOffsetY: Math.max(1, size * 0.1),
      listening: true,
    };
  };

  /**
   * Вставки идут по правой дуге фишки, выше сердца: сердце торчит справа-снизу (`hpHeartOf`, 45°),
   * поэтому первая встаёт с подъёмом вверх (−29°), следующие — по кругу против часовой стрелки.
   */
  const statusBoxOf = index => {
    const body = tokenRadius(radius.value);
    const size = Math.max(12, body * 0.5);
    // место считается от радиуса лица, а не от тела фишки: иначе край заходит на портрет
    const ring = tokenFaceRadius(radius.value) + statusOuterOf(size) + Math.max(1, body * 0.02);
    const step = (size * 1.25) / ring;
    const angle = -Math.PI * 0.16 - index * step;

    return { x: Math.cos(angle) * ring, y: Math.sin(angle) * ring, size };
  };

  const fighterStatusBadges = token =>
    fighterStatuses(token?.fighter).map((status, index) => {
      const { x, y, size } = statusBoxOf(index);
      const info = statusInfo(status.id);
      const anchor = {
        x: Number(token?.x ?? 0) + x,
        y: Number(token?.y ?? 0) + y,
        size,
        // внешний радиус вставки: по нему подсказка встаёт над плашкой, а не поверх её края
        outer: statusOuterOf(size),
      };
      // срок — у экземпляра статуса, а не в реестре: без него игрок не знает, когда помеха снимется
      const text = [info?.text, status.untilText].filter(Boolean).join(' ');

      // плашка рисуется только картинкой: пока файл не загрузился, её просто нет
      return {
        id: status.id,
        title: info?.title ?? status.id,
        text,
        // координаты полотна: подсказка живёт в отдельном слое и без смещения на `token` встаёт в угол поля
        anchor,
        image: statusArtConfig(info?.art, status.id, x, y, size),
      };
    });

  /**
   * Фишка целиком — все слои одной пачкой для молекулы `FighterToken`: тень → кольца состояния → тёмное
   * поле → металлическая основа → портрет или буква → сердце → плашки статусов. Порядок отрисовки
   * живёт здесь, а не в разметке доски; наведение и клик остаются за молекулой.
   */
  const tokenConfigsOf = token => {
    const avatar = avatarOf(token);
    const pulses = isPulsingFighter(token) ? fighterPulseLayers(token) : [];
    return {
      // двойная волна у отмеченной цели: две дорожки расширяются в противофазе, свечение ярче
      pulses,
      pulse: pulses[0] ?? null,
      shadow: fighterShadowConfig(token),
      halo: fighterHaloConfig(token),
      body: fighterBodyConfig(),
      art: fighterArtConfig(tintedTokenArt(token.color)),
      field: fighterFieldLightConfig(),
      avatar: avatar
        ? { clipFunc: fighterAvatarClip(token), image: fighterAvatarConfig(token) }
        : null,
      label: avatar ? null : fighterLabelConfig(token),
      heart: read(source.hpBadges) ? fighterHpHeart(token) : null,
      badges: fighterStatusBadges(token),
    };
  };

  /**
   * Подсказка статуса — **над его плашкой, остриём в неё**. Konva цепляет Label остриём к точке
   * привязки, поэтому x — это центр плашки (раньше сдвигали на размер, и острие уходило в сторону,
   * а подсказка висела сбоку), y — чуть выше внешнего края вставки.
   */
  const statusTipAnchorConfig = anchor => ({
    x: anchor.x,
    y: anchor.y - (anchor.outer ?? anchor.size / 2) - 8,
    listening: false,
  });

  // Ширина задана: без неё Konva не переносит строки, и описание растягивалось в одну длинную полосу
  const statusTipTextConfig = badge => ({
    text: `${badge.title}\n${badge.text}`,
    width: 280,
    wrap: 'word',
    fontSize: 12,
    lineHeight: 1.35,
    padding: 9,
    fill: '#f5f5f7',
    listening: false,
  });

  const clickTargetOf = target => clickTarget(target);

  const cellAt = (point, transform) =>
    point ? cellAtPoint(nodes.value, cellAreaRadius(), transform, point) : null;

  /**
   * Клетки с видимыми фишками: под фишкой подсказка о землях не нужна — там своя подсказка бойца.
   * Читаем отрисованные токены, а не состояние игроков: скрытая чужая фишка на расстановке
   * не должна отнимать у клетки её земли.
   */
  const cellsWithFighters = computed(() => {
    const ids = new Set();
    for (const token of placedFighters.value) {
      const cellId = token.fighter?.currentPosition;
      if (cellId != null) ids.add(String(cellId));
    }
    return ids;
  });

  const cellTipAnchorConfig = node => ({
    x: Number(node?.x) || 0,
    // остриё почти касается кружка: подсказка стоит над клеткой, а не висит в отдалении
    y: (Number(node?.y) || 0) - radius.value - 4,
    listening: false,
  });

  // временная земля — тоже земля клетки, но до конца хода: подсказка говорит это словами
  const cellTipPartsOf = node => {
    const permanent = new Set(nodeTerrains(node));
    return nodeAllTerrains(node).map(terrain =>
      permanent.has(terrain) ? nameOf(terrain) : `${nameOf(terrain)} (до конца хода)`,
    );
  };

  const cellTipTextConfig = node => ({
    text: cellTipPartsOf(node).join(' · '),
    fontSize: 12,
    lineHeight: 1.35,
    padding: 9,
    fill: '#f5f5f7',
    listening: false,
  });

  /**
   * Одна подсказка над доской — что сейчас под курсором и как её поставить для молекулы `BoardTips`:
   * плашка статуса важнее фишки, фишка важнее клетки; одновременно рисуется только одна.
   */
  const tipConfigOf = ({ status = null, fighter = null, cell = null } = {}) => {
    const tag = fighterTipTagConfig();
    if (status) {
      return {
        anchor: statusTipAnchorConfig(status.anchor),
        tag,
        text: statusTipTextConfig(status),
      };
    }
    if (fighter) {
      return {
        anchor: fighterTipAnchorConfig(fighter),
        tag,
        text: fighterTipTextConfig(fighter),
      };
    }
    if (cell) {
      return {
        anchor: cellTipAnchorConfig(cell),
        tag,
        text: cellTipTextConfig(cell),
      };
    }
    return null;
  };

  // Наведение живёт здесь, а не в разметке доски: молекулы фишки и подсказки читают его напрямую.
  const hoveredFighter = ref(null);
  const hoveredStatus = ref(null);
  const hoveredCell = ref(null);

  const hoverFighter = token => {
    hoveredFighter.value = token;
  };
  const clearHoveredFighter = () => {
    hoveredFighter.value = null;
  };
  const hoverStatus = badge => {
    hoveredStatus.value = badge;
  };
  const clearHoveredStatus = () => {
    hoveredStatus.value = null;
  };
  const hoverCell = node => {
    hoveredCell.value = node;
  };
  const clearHoveredCell = () => {
    hoveredCell.value = null;
  };

  const tipOf = computed(() =>
    tipConfigOf({
      status: hoveredStatus.value,
      fighter: hoveredFighter.value,
      cell: hoveredCell.value,
    }),
  );

  /** Клетка под курсором, о которой есть что сказать: без видимой фишки и со землями. */
  const cellTipNodeAt = (point, transform) => {
    const id = cellAt(point, transform);
    if (id == null || cellsWithFighters.value.has(String(id))) return null;
    const node = nodeById.value.get(String(id)) ?? null;
    return node && cellTipPartsOf(node).length ? node : null;
  };

  return {
    nodes,
    radius,
    bounds,
    boardKey,
    inPlacement,
    dropCellId,
    isDropCell,
    isActiveCell,
    isPulsingCell,
    isPulsingFighter,
    pulseActive,
    pulse,
    setDropCell,
    setPulse,
    isPlacementCell,
    sectorsOf,
    sectorConfig,
    temporaryMarksOf,
    dividersOf,
    patternsOf,
    nodeCircleConfig,
    nodeOutlineConfig,
    nodeOutlineConfig,
    cellGlowConfig,
    cellGlowLayers,
    cellHitConfig,
    cellPulseConfig,
    cellRingConfig,
    cellConfigsOf,
    highlightOf,
    highlightNodes,
    edgeLines,
    startMarkersOf,
    startMarkerOf,
    startMarkerNodes,
    placedFighters,
    fighterHaloConfig,
    fighterPulseConfig,
    fighterPulseLayers,
    fighterShadowConfig,
    fighterBodyConfig,
    fighterArtConfig,
    fighterLabelConfig,
    fighterHpHeart,
    fighterTipAnchorConfig,
    fighterTipTagConfig,
    fighterTipTextConfig,
    cellTipAnchorConfig,
    cellTipTextConfig,
    cellTipNodeAt,
    fighterStatusBadges,
    tokenConfigsOf,
    tipConfigOf,
    tipOf,
    hoverFighter,
    clearHoveredFighter,
    hoverStatus,
    clearHoveredStatus,
    hoverCell,
    clearHoveredCell,
    statusTipAnchorConfig,
    statusTipTextConfig,
    clickTargetOf,
    cellAt,
  };
};

export default useBoardMap;
