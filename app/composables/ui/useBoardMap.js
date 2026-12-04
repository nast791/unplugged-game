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
import { STATUS_IDS, fighterStatuses, statusOf } from '#shared/constants/statuses.js';
import { nodeAllTerrains, nodeTerrains } from '#shared/helpers/placement.js';
import { useTerrains } from '~/composables/api/terrains.js';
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
  defaultCellColor,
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
import { ACCENT_TONE, HERO_INFO_TONE } from '~/constants/colors.js';
import { HEART_ART, HEART_PLACE } from '~/constants/heart.js';

// земли клетки: постоянные, затем временные (дополнительный кусок до конца хода)
const terrainsOf = node => nodeAllTerrains(node);
const permanentCountOf = node => nodeTerrains(node).length;

const read = value => (isRef(value) ? value.value : value);

// Сколько клетки может занять тень фишки: дальше начинается соседняя клетка, и пятно читается как чужая метка.
const SHADOW_ROOM = 0.93;

// Ширина оправы на картинке статуса — доля диаметра: по ней считаются диаметр вставки и её место на фишке.
const STATUS_BEZEL_SCALE = 0.075;

export const useBoardMap = source => {
  const { colorOf, nameOf, tileOf, palette } = useTerrains();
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

  // Окно открыто умением героя: подсветка идёт запасным тоном Анубиса, а не цветом фазы.
  const skillWindow = computed(() => read(source.skillWindow) === true);

  // кандидаты умения подсвечивают КЛЕТКИ, где стоят: сами фишки остаются без колец (m01938)
  const skillFighterCells = computed(() => {
    if (!skillWindow.value) return new Set();
    const marked = pickedFighters.value.size ? pickedFighters.value : highlightedFighters.value;
    const cells = new Set();

    for (const player of read(source.players) || []) {
      for (const fighter of player.fighters || []) {
        if (!marked.has(String(fighter.id))) continue;
        if (fighter.currentPosition == null) continue;
        cells.add(String(fighter.currentPosition));
      }
    }

    return cells;
  });

  const phaseTone = () =>
    skillWindow.value && !skillFighterCells.value.size ? HERO_INFO_TONE : PLACEMENT.free;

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

  // подсветка фазы — это всегда ожидание клика по клетке: кольцо живёт на тех же клетках, где и в расстановке
  const activeCells = computed(() => {
    const ids = new Set(highlightedCells.value);
    for (const id of placementCells.value.keys()) ids.add(id);
    for (const id of skillFighterCells.value) ids.add(id);
    return ids;
  });
  const isActiveCell = node => activeCells.value.has(String(node.id));

  // выбор бойца (бой, окно цели) — фаза просит клик по бойцу, а не по клетке
  const pickFighters = computed(() => read(source.pickFighters) === true);
  const pickFighterIds = computed(() =>
    pickFighters.value ? new Set(highlightedFighters.value) : new Set(),
  );
  // Рамка фазы и окно выбора бойца мигают так же, как клетки для перехода: волна по краю клетки.
  const isPulsingFighter = token => {
    const id = String(token.fighter.id);
    if (pickFighterIds.value.has(id)) return true;
    if (id === battleMarks.value.attacker || id === battleMarks.value.defender) return true;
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
      framedFighters.value.size > 0 ||
      battleMarks.value.attacker != null ||
      battleMarks.value.defender != null,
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
  // они живут в своих слоях, иначе кэш сбрасывался бы на каждый клик. Палитра и загруженные плитки
  // входят: картинки и цвета приходят с сервера уже после первого кадра, и без них кэш остался бы пустым.
  const boardKey = computed(() => {
    const cells = nodes.value.map(
      node => `${node.id}@${node.x},${node.y}:${terrainsOf(node).join('+')}`,
    );
    const markers = startMarkersOf.value.map(marker => marker.id).join(',');
    return `${radius.value}|${cells.join('|')}|${markers}|${Object.keys(tileImages.value).length}|${Object.keys(palette.data.value ?? {}).length}`;
  });

  const nodeStroke = () => ({ color: STROKE.edgeColor, width: STROKE.cell });

  const nodeCircleConfig = node => {
    const stroke = nodeStroke(node);
    return {
      radius: radius.value,
      // палитра ещё не пришла — клетка залита тоном линий-соединителей, поле не пустует
      fill: colorOf(terrainsOf(node)[0]) ?? defaultCellColor,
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

  /**
   * Блик по верхней кромке круга. На тёмном столе одной тени объём не даёт — её почти не видно,
   * поэтому диск приподнимает светлая дуга сверху; она рисуется поверх текстуры и уходит под обводку.
   */
  const nodeRimConfig = () => ({
    innerRadius: radius.value - 3,
    outerRadius: radius.value - 1,
    angle: 180,
    rotation: 180,
    fill: 'rgba(255, 255, 255, 0.16)',
    listening: false,
  });

  const cellGlowLevel = node => {
    if (isBusyCell(node)) return 0;
    return isDropCell(node) ? 3 : isHighlighted(node) ? 2 : 1;
  };

  const cellGlowConfig = node => {
    const level = cellGlowLevel(node);
    const spread = radius.value + PLACEMENT.stroke + 1;
    const tone = phaseTone();
    return {
      radius: spread,
      stroke: tone,
      strokeWidth: 10,
      opacity: level ? 0.14 + 0.07 * level : 0,
      shadowColor: tone,
      shadowBlur: 14 + 5 * level,
      shadowOpacity: level ? Math.min(1, 0.18 + 0.08 * level) : 0,
      shadowForStrokeEnabled: true,
      listening: false,
    };
  };

  /** Кольцо-кандидат: тонкая расходящаяся волна. Под курсором она крупнее — там бросок уже решён. */
  const CELL_WAVE = { near: 2, far: 16, width: 6, peak: 0.22 };
  const DROP_WAVE = { near: 8, far: 24, width: 10, peak: 0.3 };

  const cellPulseConfig = node => {
    const wave = isDropCell(node) ? DROP_WAVE : CELL_WAVE;
    const tone = phaseTone();
    return {
      radius: radius.value + PLACEMENT.stroke + 2,
      stroke: tone,
      strokeWidth: wave.width,
      opacity: 0,
      listening: false,
      pulseRing: true,
      baseRadius: radius.value,
      pulseNear: wave.near,
      pulseFar: wave.far,
      pulseWidth: wave.width,
      pulsePeak: wave.peak,
    };
  };

  /** Область клетки: кружок плюс кольцо-кандидат и свечение, которые рисуются снаружи. */
  const cellAreaRadius = () => radius.value + PLACEMENT.stroke + PLACEMENT.hit;

  const cellHitConfig = () => ({
    radius: cellAreaRadius(),
    fill: 'transparent',
    listening: true,
  });

  const cellRingConfig = node => {
    const busy = isBusyCell(node);
    const tone = phaseTone();
    return {
      radius: radius.value + PLACEMENT.stroke,
      fill: undefined,
      opacity: busy ? 0.5 : 1,
      stroke: busy ? PLACEMENT.busy : tone,
      strokeWidth: PLACEMENT.stroke,
      shadowColor: tone,
      shadowBlur: 0,
      shadowOpacity: 0,
      listening: false,
    };
  };

  /** Подсветка одной клетки: гало и кольцо активной плюс волна под курсором или ожидания клика. */
  const highlightOf = node => {
    const active = isActiveCell(node);
    const pulse = isDropCell(node) || isPulsingCell(node);
    if (!active && !pulse) return null;
    return {
      glow: active ? cellGlowConfig(node) : null,
      ring: active ? cellRingConfig(node) : null,
      pulse: pulse ? cellPulseConfig(node) : null,
    };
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

  onMounted(() => {
    if (pulseActive.value) startPulse();
    for (const terrain of boardTerrains.value) loadTile(terrain);
    for (const id of STATUS_IDS) {
      const art = statusOf(id)?.art;
      if (!art) continue;
      const image = new Image();
      image.onload = () => {
        statusImages.value = { ...statusImages.value, [id]: image };
      };
      image.src = art;
    }
    const heart = new Image();
    heart.onload = () => {
      heartImage.value = heart;
    };
    heart.src = HEART_ART;
  });

  const patternsOf = node =>
    cellPatterns(terrainsOf(node), radius.value).map(pattern => {
      const spec = tileOf(pattern.terrain);
      const image = tileImages.value[pattern.terrain] ?? null;
      if (!spec || !image) return { ...pattern, tile: null };
      return {
        ...pattern,
        tile: patternTileConfig(radius.value, image, spec),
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
      rim: nodeRimConfig(),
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
          color: player.color || '#141414',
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

  const fighterAvatarClip = () => {
    const edgeR = tokenRadius(radius.value);
    return ctx => {
      ctx.beginPath();
      ctx.arc(0, 0, edgeR, 0, Math.PI * 2, false);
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

  // Кольцо битвы и умения стоит на границе клетки — там же, где кольцо доступных клеток: фишка обведена снаружи.
  const FIGHTER_RING = { width: 5, picked: 7 };
  const fighterRingRadius = () => radius.value + PLACEMENT.stroke;

  // Выбор игрока, роль в битве и отмеченная цель умения не спорят: битва остаётся цветом боя.
  const isAccentSelected = token => {
    const id = String(token.fighter.id);
    const fighting = battleMarks.value.attacker === id || battleMarks.value.defender === id;
    if (fighting) return false;
    if (String(read(source.selectedFighterId)) === id) return true;
    if (highlightedFighters.value.has(id)) {
      return !skillWindow.value || pickedFighters.value.has(id);
    }
    return skillWindow.value && pickedFighters.value.has(id);
  };

  const fighterHaloConfig = token => {
    const id = String(token.fighter.id);
    const attacker = battleMarks.value.attacker === id;
    const defender = battleMarks.value.defender === id;

    // красный — только у того, кто бьёт: рамка фазы и роль защитника рисуются голубым
    const framed = framedFighters.value.has(id);
    const candidate = skillWindow.value && highlightedFighters.value.has(id);
    const highlighted =
      !attacker && !defender && !skillWindow.value && highlightedFighters.value.has(id);
    const marked = Boolean(attacker || defender);
    const picked = pickedFighters.value.has(id);
    const accent = isAccentSelected(token);
    const alive = attacker || framed || highlighted || marked || picked || accent || candidate;
    const pickedInSkill = skillWindow.value && picked && !marked;

    // выбор показывает тень-подсветка под фишкой (активный цвет), поэтому кольца у него нет
    const outer = marked;
    const ring = outer ? fighterRingRadius() : radius.value * (alive ? 0.92 : 0.82);
    const tone = attacker
      ? '#dc2626'
      : defender
        ? '#0ea5e9'
        : framed || highlighted || picked
          ? ACCENT_TONE
          : 'transparent';
    // отмеченная умением цель светится как активная фишка: тень вместо кольца
    const shadowed = accent && pickedInSkill;
    return {
      radius: ring,
      fill: 'transparent',
      opacity: alive ? 1 : 0.35,
      stroke: shadowed ? 'transparent' : tone,
      strokeWidth: shadowed
        ? 0
        : outer
          ? FIGHTER_RING.width
          : picked
            ? FIGHTER_RING.picked
            : framed || highlighted
              ? FIGHTER_RING.width
              : 0,
      listening: false,
    };
  };

  const FIGHTER_WAVE = { near: 2, far: 14, width: 5, peak: 0.3 };

  const fighterPulseConfig = token => {
    const id = String(token.fighter.id);
    const attacker = battleMarks.value.attacker === id;
    const defender = battleMarks.value.defender === id;
    const outer = attacker || defender;
    const base = outer ? fighterRingRadius() : radius.value * 0.92;
    return {
      radius: base,
      stroke: attacker ? '#dc2626' : defender ? '#0ea5e9' : ACCENT_TONE,
      strokeWidth: FIGHTER_WAVE.width,
      opacity: 0,
      listening: false,
      pulseRing: true,
      baseRadius: base,
      pulseNear: FIGHTER_WAVE.near,
      pulseFar: FIGHTER_WAVE.far,
      pulseWidth: FIGHTER_WAVE.width,
      pulsePeak: FIGHTER_WAVE.peak,
    };
  };

  // Фишка объёмная: кромка цвета героя со светом сверху, вдавленное поле под портрет и блик по кромке.
  // Внешней обводки нет — тонкая тёмная линия по контуру «сплющивала» фишку; край держит тень.
  // Контраст кромки усилен (решение владельца, «по объёму и контрасту как на референсе»): светлее свет,
  // глубже тень, иначе на тёмном столе кольцо читалось плоско.
  const fighterShades = color => ({
    high: shadeColor(color, 0.62),
    light: shadeColor(color, 0.12),
    base: color,
    deep: shadeColor(color, -0.68),
  });

  // Тень под фишкой: мягкое пятно снизу, чтобы фишка стояла на поле, а не лежала на нём.
  // У выбранной фишки это ровное свечение вокруг — со всех сторон одинаково, без перекоса вниз.
  const fighterShadowConfig = token => {
    const body = tokenRadius(radius.value);
    const accent = isAccentSelected(token);
    // за клетку тень не выходит: поле рисуется кружками, и пятно на соседе читается как чужая метка
    const room = radius.value * SHADOW_ROOM;
    const dropY = body * 0.42;
    const glow = accent ? Math.min(body * 1.18, room) : 0;
    const radiusX = accent ? glow : Math.min(body * 1.06, room);
    const radiusY = accent ? glow : Math.min(body * 0.92, Math.max(2, room - dropY));
    // плотное кольцо света начинается сразу за фишкой и тает к краю клетки — на светлой пустыне не хуже, чем на камне
    const edge = glow > 0 ? body / glow : 0;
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
            'rgba(255, 127, 80, 0.9)',
            Math.max(0, edge - 0.02),
            'rgba(255, 127, 80, 0.9)',
            Math.min(0.95, edge + 0.16),
            'rgba(255, 127, 80, 0.75)',
            1,
            'rgba(255, 127, 80, 0)',
          ]
        : [0, 'rgba(15, 23, 42, 0.55)', 1, 'rgba(15, 23, 42, 0)'],
      fillPriority: 'radial-gradient',
      listening: false,
    };
  };

  // Кромка выпуклая: чем дальше от точки света в верхнем левом углу, тем темнее — круг читается куполом.
  const fighterBodyConfig = token => {
    const body = tokenRadius(radius.value);
    const shades = fighterShades(token.color);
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

  // Скругление к самому краю: тёмная кромка по всему контуру, мягкая, без линии-обводки.
  const fighterRimShadeConfig = () => {
    const body = tokenRadius(radius.value);
    return {
      radius: body,
      fillRadialGradientStartPoint: { x: 0, y: 0 },
      fillRadialGradientEndPoint: { x: 0, y: 0 },
      fillRadialGradientStartRadius: 0,
      fillRadialGradientEndRadius: body,
      fillRadialGradientColorStops: [
        0,
        'rgba(15, 23, 42, 0)',
        0.66,
        'rgba(15, 23, 42, 0)',
        1,
        'rgba(15, 23, 42, 0.46)',
      ],
      fillPriority: 'radial-gradient',
      listening: false,
    };
  };

  const fighterFaceConfig = token => {
    const body = tokenRadius(radius.value);
    const face = tokenFaceRadius(radius.value);
    return {
      radius: face,
      fillRadialGradientStartPoint: { x: -face * 0.25, y: -face * 0.3 },
      fillRadialGradientEndPoint: { x: face * 0.5, y: face * 0.7 },
      fillRadialGradientStartRadius: 0,
      fillRadialGradientEndRadius: face * 1.5,
      fillRadialGradientColorStops: [
        0,
        shadeColor(token.color, 0.02),
        1,
        shadeColor(token.color, -0.78),
      ],
      fillPriority: 'radial-gradient',
      stroke: 'rgba(15, 23, 42, 0.45)',
      strokeWidth: Math.max(2, (body - face) * 0.42),
      listening: false,
    };
  };

  // Блик на кромке — серп света по верхнему краю: кольцо от сдвинутого центра, без среза на конце.
  const fighterShineConfig = token => {
    const body = tokenRadius(radius.value);
    return {
      radius: body,
      x: 0,
      y: 0,
      fillRadialGradientStartPoint: { x: -body * 0.34, y: -body * 0.4 },
      fillRadialGradientEndPoint: { x: -body * 0.34, y: -body * 0.4 },
      fillRadialGradientStartRadius: body * 0.6,
      fillRadialGradientEndRadius: body * 1.06,
      fillRadialGradientColorStops: [
        0,
        'rgba(255, 255, 255, 0)',
        0.5,
        'rgba(255, 255, 255, 0.85)',
        1,
        'rgba(255, 255, 255, 0)',
      ],
      fillPriority: 'radial-gradient',
      listening: false,
    };
  };

  // Поле портрета вдавлено: затемнение по краю круга, поверх аватара, — иначе портрет лежит заподлицо.
  const fighterFaceEdgeConfig = token => {
    const face = tokenFaceRadius(radius.value);
    return {
      radius: face,
      fillRadialGradientStartPoint: { x: 0, y: 0 },
      fillRadialGradientEndPoint: { x: 0, y: 0 },
      fillRadialGradientStartRadius: face * 0.64,
      fillRadialGradientEndRadius: face,
      fillRadialGradientColorStops: [0, 'rgba(15, 23, 42, 0)', 1, 'rgba(15, 23, 42, 0.42)'],
      fillPriority: 'radial-gradient',
      listening: false,
    };
  };

  const fighterLabelConfig = token => {
    const face = tokenFaceRadius(radius.value);
    const fontSize = Math.max(8, Math.round(face * 1.1));
    return {
      text: String(token.fighter.name || token.fighter.id).slice(0, 1),
      fontSize,
      fontStyle: 'bold',
      fill: tokenInk(token.color),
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

  /**
   * Статусы — **вставки по правой дуге фишки, выше сердца** (решение владельца, по референсу):
   * сердце торчит справа-снизу (`hpHeartOf`, 45°), поэтому первая плашка встаёт на правую дугу с
   * подъёмом вверх (−29°), следующие идут по кругу против часовой стрелки. Шаг — 1.25 диаметра плашки:
   * кучно (просьба владельца «чуть поближе»), но ободки не касаются — ближе 1.25 они слипаются.
   *
   * Плашка рисуется картинкой из реестра (`art`), своя у каждого статуса.
   */
  /** Внешний радиус вставки: стекло плюс бронзовая оправа (тёмного контура под ней больше нет). */
  const statusOuterOf = size => size / 2 + Math.max(1.5, size * STATUS_BEZEL_SCALE);

  /**
   * Плашка-картинка (референс владельца): если у статуса есть `art` и файл уже загрузился, вставка
   * рисуется картинкой целиком — фактуру янтаря геометрией не повторить. Тень вешает канва: без неё
   * камень смотрится наклейкой, а не выпуклой вставкой на столе.
   */
  const statusArtConfig = (status, x, y, size) => {
    const art = status?.art;
    const image = statusImages.value[String(status?.id)];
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

  const statusBoxOf = index => {
    const body = tokenRadius(radius.value);
    const size = Math.max(12, body * 0.5);
    // плашка сидит на ободке фишки и не залезает на портрет: место считается от радиуса лица,
    // а не от тела фишки — иначе при любом размере край заходил на изображение
    const ring = tokenFaceRadius(radius.value) + statusOuterOf(size) + Math.max(1, body * 0.02);
    // шаг — 1.25 диаметра плашки: соседние вставки стоят кучно, но не касаются друг друга
    // (1.5 было далеко, ближе 1.25 ободки начинают слипаться)
    const step = (size * 1.25) / ring;
    const angle = -Math.PI * 0.16 - index * step;

    return { x: Math.cos(angle) * ring, y: Math.sin(angle) * ring, size };
  };

  const fighterStatusBadges = token =>
    fighterStatuses(token?.fighter).map((status, index) => {
      const { x, y, size } = statusBoxOf(index);
      const anchor = {
        x: Number(token?.x ?? 0) + x,
        y: Number(token?.y ?? 0) + y,
        size,
        // внешний радиус вставки: по нему подсказка встаёт над плашкой, а не поверх её края
        outer: statusOuterOf(size),
      };
      // срок — у экземпляра статуса, а не в реестре: без него игрок не знает, когда помеха снимется
      const text = [status.text, status.untilText].filter(Boolean).join(' ');

      // плашка рисуется **только картинкой**: своего векторного вида у статусов больше нет (решение
      // владельца). Пока файл не загрузился, плашки просто нет — подменять её другим рисунком нельзя,
      // иначе игрок увидит не тот статус
      return {
        id: status.id,
        title: status.title,
        // срок — у экземпляра статуса, а не в реестре: без него игрок не знает, когда помеха снимется
        text,
        // **координаты полотна**, а не фишки: плашка — ребёнок группы фишки и рисуется от её центра,
        // а подсказка живёт в отдельном слое, и без смещения на `token` она вставала в левый верхний
        // угол поля (из-за этого наведение на плашку не показывало ничего, замечание владельца)
        anchor,
        image: statusArtConfig(status, x, y, size),
      };
    });

  /**
   * Фишка целиком — все слои одной пачкой для молекулы `FighterToken`: тень → кольца состояния → объём →
   * лицо → портрет или буква → сердце → плашки статусов. Порядок отрисовки живёт здесь, а не в разметке
   * доски; наведение и клик остаются за молекулой.
   */
  const tokenConfigsOf = token => {
    const avatar = avatarOf(token);
    return {
      pulse: isPulsingFighter(token) ? fighterPulseConfig(token) : null,
      shadow: fighterShadowConfig(token),
      halo: fighterHaloConfig(token),
      body: fighterBodyConfig(token),
      rimShade: fighterRimShadeConfig(),
      shine: fighterShineConfig(token),
      face: fighterFaceConfig(token),
      faceEdge: fighterFaceEdgeConfig(token),
      avatar: avatar ? { clipFunc: fighterAvatarClip(), image: fighterAvatarConfig(token) } : null,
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
    nodeRimConfig,
    cellGlowConfig,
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
    fighterShadowConfig,
    fighterBodyConfig,
    fighterRimShadeConfig,
    fighterFaceConfig,
    fighterFaceEdgeConfig,
    fighterShineConfig,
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
