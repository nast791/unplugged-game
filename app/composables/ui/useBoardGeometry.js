import { seatSide } from '#shared/constants/seats.js';
import { colorLuminance, terrainColor } from '#shared/constants/terrain.js';
import { BOARD_STROKE, SCREEN_BG } from '#shared/constants/tuning.js';

export const MIN_RADIUS = 24;
export const MAX_RADIUS = 64;

export const nodeRadius = nodeSize => {
  const size = Number(nodeSize) || 72;
  return Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, size / 2));
};

/**
 * Обводки поля — в тоне фона (`SCREEN_BG.tone` в `tuning.js`). Прозрачность — **только у обводок клеток
 * и разделителей** (линия ложится на фактуру, а не закрашивает её). Соединительные линии рисуются тем же
 * тоном **без прозрачности** (просьба владельца): на полупрозрачном тоне они терялись между клетками.
 */
const STROKE_TONE = BOARD_STROKE[SCREEN_BG.tone] ?? BOARD_STROKE.dark;

/** Цвет палитры плюс альфа: `#BAD2EB` при 0,28 → `rgba(186, 210, 235, 0.28)`. */
export const edgeColorOf = ({ edge, alpha = 1 } = {}) => {
  const hex = String(edge ?? '');
  if (/\d/.test(String(alpha)) && Number(alpha) < 1 && /^#[0-9a-f]{6}$/i.test(hex)) {
    const [r, g, b] = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
    return `rgba(${r}, ${g}, ${b}, ${Number(alpha)})`;
  }
  return hex;
};

export const STROKE = {
  edge: 5,
  edgeColor: edgeColorOf(STROKE_TONE),
  // переходы — свой приглушённый стальной тон без альфы: на светлом тоне клеток они терялись
  edgeLineColor: STROKE_TONE.link ?? STROKE_TONE.edge,
  cell: 2,
  start: 2,
  highlight: 3,
  divider: 1,
};

export const SHADOW = {
  cell: {
    // объём клетки: чёрная контактная тень уходит вниз, блик по верхней кромке рисует `nodeRimConfig`
    shadowColor: 'rgba(0, 0, 0, 0.6)',
    shadowBlur: 14,
    shadowOffsetX: 0,
    shadowOffsetY: 7,
    shadowOpacity: 0.85,
  },
  edge: {
    // тень соединительной линии: линия тёмная, поэтому тень — почти чёрная и заметная, с уходом вниз:
    // так связь читается лежащей на столе, а не нарисованной поверх (просьба владельца)
    shadowColor: 'rgba(0, 0, 0, 0.6)',
    shadowBlur: 8,
    shadowOffsetX: 1,
    shadowOffsetY: 3,
    shadowOpacity: 0.85,
  },
};

export const PLACEMENT = {
  free: '#22d3ee',
  busy: '#94a3b8',
  stroke: 3,
  glow: 14,
  // насколько область клика по клетке выходит за кружок: кольцо и свечение рисуются снаружи
  hit: 15,
};

/**
 * Фишка бойца: радиус — доля радиуса клетки, поле портрета — доля радиуса фишки.
 * Портрет ложится на поле портрета и прилегает к его ободку: врезка считается по видимым
 * границам картинки (`avatarDrawBox`), поэтому прозрачные поля файла не оставляют щели.
 * Всё, что вышло за ободок, срезает кромка фишки — клип держит портрет по радиусу фишки.
 */
export const TOKEN = {
  radius: 0.72,
  face: 0.8,
};

/**
 * Рисунок аватара: видимое содержимое картинки вписывается в поле портрета целиком.
 * `content` — границы непрозрачного в пикселях картинки; масштаб считается по большей стороне,
 * поэтому ни верх, ни низ портрета не срезается (у героя кадр узкий и высокий: корона и уши
 * стоят на всю высоту), а прозрачные поля файла не оставляют щели — содержимое прилегает к ободку.
 */
export const avatarDrawBox = (faceRadius, image, content) => {
  const width = Number(image?.naturalWidth || image?.width) || 0;
  const height = Number(image?.naturalHeight || image?.height) || 0;
  const box = { x: -faceRadius, y: -faceRadius, width: faceRadius * 2, height: faceRadius * 2 };
  if (!width || !height || !content?.width || !content?.height) return box;
  const scale = (faceRadius * 2) / Math.max(content.width, content.height);
  const centerX = content.x + content.width / 2;
  const centerY = content.y + content.height / 2;
  return {
    x: -centerX * scale,
    y: -centerY * scale,
    width: width * scale,
    height: height * scale,
  };
};

export const tokenRadius = cellRadius => Math.max(8, cellRadius * TOKEN.radius);

export const tokenFaceRadius = cellRadius => tokenRadius(cellRadius) * TOKEN.face;

const colorChannels = color => {
  const hex = String(color ?? '').replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
  return [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16));
};

/** Оттенок цвета героя: `amount > 0` светлее, `amount < 0` темнее — из него собирается объём фишки. */
export const shadeColor = (color, amount) => {
  const channels = colorChannels(color);
  if (!channels) return color;
  const share = Math.max(-1, Math.min(1, Number(amount) || 0));
  const target = share >= 0 ? 255 : 0;
  const mixed = channels.map(channel => Math.round(channel + (target - channel) * Math.abs(share)));
  return `#${mixed.map(value => value.toString(16).padStart(2, '0')).join('')}`;
};

/** Цвет буквы-заглушки на поле фишки: у светлого цвета героя тёмная, у тёмного — белая. */
export const tokenInk = color => (colorLuminance(color) > 0.42 ? '#111827' : '#FFFFFF');

export const trimSegment = (from, to, radius) => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  return {
    start: { x: from.x + ux * radius, y: from.y + uy * radius },
    end: { x: to.x - ux * radius, y: to.y - uy * radius },
    length,
    normal: { x: -uy, y: ux },
  };
};

const stableHash = (leftId, rightId) => {
  const key = [String(leftId), String(rightId)].sort().join('-');
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) % 1000;
  return hash;
};

export const bendOf = (leftId, rightId) => (stableHash(leftId, rightId) % 2 === 0 ? 1 : -1);

export const bendFor = (from, to) => {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const axisAligned = dx < dy * 0.35 || dy < dx * 0.35;
  if (axisAligned) return 0;
  if (stableHash(from.id ?? from.x, to.id ?? to.x) % 3 === 0) return 0;
  return bendOf(from.id ?? from.x, to.id ?? to.x) * 0.5;
};

export const curvePoints = (from, to, radius, bend = 0) => {
  const { start, end, length, normal } = trimSegment(from, to, radius);
  const amount = bend * Math.min(12, (length || 1) * 0.05);
  const control1 = {
    x: start.x + (end.x - start.x) / 3 + normal.x * amount,
    y: start.y + (end.y - start.y) / 3 + normal.y * amount,
  };
  const control2 = {
    x: start.x + ((end.x - start.x) * 2) / 3 + normal.x * amount,
    y: start.y + ((end.y - start.y) * 2) / 3 + normal.y * amount,
  };
  return [start.x, start.y, control1.x, control1.y, control2.x, control2.y, end.x, end.y];
};

export const sectorWedges = terrains => {
  const list = Array.isArray(terrains) ? terrains.filter(Boolean) : [];
  if (list.length < 2) return [];
  const angle = 360 / list.length;
  return list.map((terrain, index) => ({
    terrain,
    color: terrainColor(terrain),
    rotation: -90 + angle * index,
    angle,
  }));
};

export const patternSectors = (terrains, radius) => {
  const list = (Array.isArray(terrains) ? terrains : []).filter(Boolean);
  if (!list.length) return [];
  const sectors = sectorWedges(list);
  if (!sectors.length) return [{ terrain: list[0], whole: true, start: 0, end: Math.PI * 2 }];
  return sectors.map(sector => ({
    terrain: sector.terrain,
    whole: false,
    start: (sector.rotation * Math.PI) / 180,
    end: ((sector.rotation + sector.angle) * Math.PI) / 180,
  }));
};

export const sectorClipFunc =
  ({ start, end, radius }) =>
  ctx => {
    ctx.beginPath();
    ctx.arc(0, 0, radius, start, end);
    ctx.lineTo(0, 0);
    ctx.closePath();
  };

export const tileClipFunc = (start, end, radius) =>
  sectorClipFunc({ start, end, radius: radius - STROKE.cell / 2 });

export const PATTERN_TILES = {
  // лёд — плиты замёрзшего озера: трещины, пузырьки, иней; плитка 1024 кладётся одной на клетку
  ice: { src: '/patterns/ice-plates.webp', diameter: 1.05, pixels: 1024 },
  lava: { src: '/patterns/lava-veins.webp', diameter: 1.05, pixels: 512 },
  forest: { src: '/patterns/forest-canopy.webp', diameter: 1.05, pixels: 512 },
  // пустыня: дюны с ветровой рябью; цельная сцена, как у болота
  desert: { src: '/patterns/desert-dunes.webp', pixels: 1024, fit: 'square' },
  // горы: хребты с гребнями и снегом в кулуарах; плитка 1024 кладётся одной на клетку
  mountains: { src: '/patterns/mountain-ridges.webp', diameter: 1.05, pixels: 1024 },
  water: { src: '/patterns/water-marble.webp', diameter: 1.05, pixels: 512 },
  // кристаллы: крупная друза на тёмной земле; цельная сцена, как у болота
  crystal: { src: '/patterns/crystal-druse.webp', pixels: 1024, fit: 'square' },
  // болото — цельная сцена (мох и окна стоячей воды, коряга у края): `fit: 'square'` вписывает картинку
  // **целиком**, квадрат по размеру клетки, углы срезает круг. Исходник 1024: клетку приближают зумом
  swamp: { src: '/patterns/swamp-fen.webp', pixels: 1024, fit: 'square' },
  // грибница — цельная сцена: поляна грибов на перегное, как у болота и мёртвых земель
  fungus: { src: '/patterns/fungus-scene.webp', pixels: 1024, fit: 'square' },
  // маковые поля — тоже цельная сцена: головастики маков на зелени, ничего не режется и не съезжает
  poppy: { src: '/patterns/poppy-meadow.webp', pixels: 1024, fit: 'square' },
  // мёртвые земли — тоже цельная сцена (трещины с углями, пепел, кости): одна картинка на клетку,
  // как у болота, поэтому повтора и швов здесь нет
  dead: { src: '/patterns/dead-lands.webp', pixels: 1024, fit: 'square' },
  // джунгли — цельная сцена (тёмный полог с пальмовыми вайями), как у болота и мёртвых земель
  jungle: { src: '/patterns/jungle-canopy.webp', pixels: 1024, fit: 'square' },
};

export const patternTileConfig = (radius, image, tile) => {
  const side = radius * 2;

  // цельная сцена: картинка кладётся **одним квадратом по размеру клетки** — сторона равна диаметру
  // круга (и ширина, и высота), лишнее по углам срезает круг. Так видно кадр целиком по осям,
  // без повтора плитки. Такую плитку рисует `v-image`, а не заливка-узор
  if (tile.fit === 'square') {
    return {
      image: image ?? undefined,
      x: -side / 2,
      y: -side / 2,
      width: side,
      height: side,
      listening: false,
    };
  }

  const scale = (side * tile.diameter) / tile.pixels;
  return {
    x: -side / 2,
    y: -side / 2,
    width: side,
    height: side,
    fillPatternImage: image ?? undefined,
    fillPatternRepeat: 'repeat',
    fillPatternScaleX: scale,
    fillPatternScaleY: scale,
    listening: false,
  };
};

export const cellPatterns = (terrains, radius) => {
  if (!(radius > 0)) return [];
  const list = (Array.isArray(terrains) ? terrains : []).filter(Boolean).map(String);
  return patternSectors(list, radius).map(sector => ({
    terrain: sector.terrain,
    start: sector.start,
    end: sector.end,
    clipFunc: sectorClipFunc({ ...sector, radius }),
  }));
};

export const sectorDividers = (terrains, radius) => {
  const sectors = sectorWedges(terrains);
  if (sectors.length < 2) return [];
  return sectors.map(sector => {
    const angle = (sector.rotation * Math.PI) / 180;
    return {
      points: [0, 0, Math.cos(angle) * radius, Math.sin(angle) * radius],
      stroke: STROKE.edgeColor,
      strokeWidth: STROKE.divider,
      listening: false,
    };
  });
};

export const markerSide = (node, centre) =>
  seatSide(node?.position) ?? markerPlacement(node, centre);

export const markerPlacement = (node, centre) => {
  if (!node || !centre) return 'right';
  const dx = node.x - centre.x;
  const dy = node.y - centre.y;
  if (Math.abs(dx) >= Math.abs(dy) * 1.15) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
};

export const MARKER = {
  // кружок номера места: доля радиуса клетки и нижняя граница — цифра должна читаться на мелком поле
  sizeFactor: 0.22,
  minSize: 9,
  textFactor: 0.92,
  fill: '#000000',
  text: '#FFFFFF',
  outline: '#FFFFFF',
  outlineWidth: 1.5,
};

export const heroMarker = (node, radius, placement = 'right') => {
  const order = Number(node?.position);
  if (node?.heroStart !== true || !Number.isFinite(order) || order <= 0) return null;

  const size = Math.max(MARKER.minSize, Math.round(radius * MARKER.sizeFactor));
  const centre = {
    right: { x: radius, y: 0 },
    left: { x: -radius, y: 0 },
    top: { x: 0, y: -radius },
    bottom: { x: 0, y: radius },
  }[placement] ?? { x: radius, y: 0 };
  const originX = (Number(node?.x) || 0) + centre.x;
  const originY = (Number(node?.y) || 0) + centre.y;
  const fontSize = Math.max(8, Math.round(size * MARKER.textFactor));

  return {
    size,
    disc: {
      x: originX,
      y: originY,
      radius: size,
      fill: MARKER.fill,
      stroke: MARKER.outline,
      strokeWidth: MARKER.outlineWidth,
      listening: false,
    },
    label: {
      x: originX - size,
      y: originY - fontSize / 2,
      width: size * 2,
      align: 'center',
      text: String(order),
      fontSize,
      fontStyle: 'bold',
      fill: MARKER.text,
      listening: false,
    },
  };
};

export const markerBox = (node, radius, placement = 'right') => {
  const marker = heroMarker(node, radius, placement);
  if (!marker) return null;
  const half = marker.size + MARKER.outlineWidth / 2;
  return {
    minX: marker.disc.x - half,
    minY: marker.disc.y - half,
    maxX: marker.disc.x + half,
    maxY: marker.disc.y + half,
  };
};

export const startMarkers = (nodes, radius, { show = false } = {}) => {
  if (!show) return [];
  const list = (Array.isArray(nodes) ? nodes : []).filter(
    node => node && Number.isFinite(node.x) && Number.isFinite(node.y),
  );
  if (!list.length) return [];
  const xs = list.map(node => node.x);
  const ys = list.map(node => node.y);
  const centre = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
  return list
    .map(node => {
      const placement = markerSide(node, centre);
      const marker = heroMarker(node, radius, placement);
      return marker ? { id: String(node.id), placement, ...marker } : null;
    })
    .filter(Boolean);
};

export const placementOngoing = players =>
  (Array.isArray(players) ? players : []).some(player => player?.placementReady !== true);

export const placementMarkers = (nodes, radius, players) =>
  startMarkers(nodes, radius, { show: placementOngoing(players) });

export const clickTarget = node => {
  let current = node;
  while (current && typeof current.getAttr === 'function') {
    const kind = current.getAttr('cellName');
    if (kind === 'fighter') {
      return {
        kind: 'fighter',
        fighterId: current.getAttr('fighterId'),
        playerId: current.getAttr('ownerId'),
      };
    }
    if (kind === 'cell') return { kind: 'cell', cellId: current.getAttr('cellId') };
    current = typeof current.getParent === 'function' ? current.getParent() : null;
  }
  return null;
};

export const cellAtPoint = (nodes, radius, transform, point) => {
  const scaleX = Number(transform?.scaleX ?? transform?.scale) || 1;
  const scaleY = Number(transform?.scaleY ?? transform?.scale) || 1;
  const x = (Number(point?.x) - Number(transform?.x ?? 0)) / scaleX;
  const y = (Number(point?.y) - Number(transform?.y ?? 0)) / scaleY;

  let found = null;
  let best = Infinity;
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
    const distance = Math.hypot(x - node.x, y - node.y);
    if (!(distance <= radius) || distance >= best) continue;
    best = distance;
    found = String(node.id);
  }
  return found;
};

export const fieldBounds = (nodes, radius, { showMarkers = true } = {}) => {
  const list = (Array.isArray(nodes) ? nodes : []).filter(
    node => node && Number.isFinite(node.x) && Number.isFinite(node.y),
  );
  if (!list.length) return { minX: 0, minY: 0, maxX: 400, maxY: 300 };

  const pad = radius + STROKE.highlight / 2;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of list) {
    minX = Math.min(minX, node.x - pad);
    minY = Math.min(minY, node.y - pad);
    maxX = Math.max(maxX, node.x + pad);
    maxY = Math.max(maxY, node.y + pad);
  }

  const centre = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  if (showMarkers) {
    for (const node of list) {
      const box = markerBox(node, radius, markerSide(node, centre));
      if (!box) continue;
      minX = Math.min(minX, box.minX);
      minY = Math.min(minY, box.minY);
      maxX = Math.max(maxX, box.maxX);
      maxY = Math.max(maxY, box.maxY);
    }
  }
  return { minX, minY, maxX, maxY };
};
