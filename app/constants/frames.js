/**
 * Тона рамок карты и гекса бойца в окне битвы. Одна таблица на оба места: золото — активная карта
 * (те же тона, что у гекса героя, чей ход), `defense` — карта и гекс на позиции защиты (цвет роли,
 * как обводка аватара защитника), сталь — задизейбленная карта. Базовые тона выбора приходят из
 * `board.js` — там же, где подсветки доски.
 *
 * `line` — тон второй тонкой рамки; его же берут разделитель под заголовком карты и бегунок скролла
 * (`--card-line` в `Card.vue`). `glow` — цвет и альфы трёх слоёв ореола (ближний, средний, дальний).
 */
import { HIGHLIGHTS } from './board.js';
import { CARD_TYPE_COLORS } from './cards.js';

/**
 * Обводка карты в колоде героя: цвет лейбла типа, но светлее и с заметным градиентом — верх
 * подсвечен, низ уходит в глубину; по кромке чуть прозрачности, чтобы не выглядело однотонно.
 */
const CARD_TONES = Object.fromEntries(
  Object.entries(CARD_TYPE_COLORS).map(([type, { light, deep }]) => {
    const top = `color-mix(in srgb, ${light} 42%, #ffffff 58%)`;
    const bottom = `color-mix(in srgb, ${deep} 78%, #ffffff 22%)`;
    const gradient = `linear-gradient(color-mix(in srgb, ${top} 96%, transparent), color-mix(in srgb, ${bottom} 96%, transparent))`;

    return [
      `card-${type}`,
      {
        line: `color-mix(in srgb, ${light} 45%, transparent)`,
        gradient,
        light,
        deep,
        solid: deep,
        glow: { tone: light, alphas: [30, 18, 9] },
      },
    ];
  }),
);

export const FRAME_TONES = {
  active: {
    line: 'rgba(242, 210, 154, 0.2)',
    gradient: `linear-gradient(${HIGHLIGHTS.attack.light}, ${HIGHLIGHTS.attack.deep})`,
    // концы градиента для конвы: одним цветом — кольцо фишки, парой — мини-градиент обводки
    ...HIGHLIGHTS.attack,
    glow: { tone: 'var(--color-gold-soft)', alphas: [85, 65, 40] },
  },
  defense: {
    line: 'rgba(34, 211, 238, 0.28)',
    gradient: `linear-gradient(${HIGHLIGHTS.defense.light}, ${HIGHLIGHTS.defense.deep})`,
    ...HIGHLIGHTS.defense,
    glow: { tone: 'var(--color-info)', alphas: [85, 65, 40] },
  },
  ...CARD_TONES,
  disabled: {
    line: 'color-mix(in srgb, var(--color-dim) 28%, transparent)',
    gradient:
      'linear-gradient(color-mix(in srgb, var(--color-dim) 62%, #ffffff 38%), color-mix(in srgb, var(--color-dim) 72%, #05070a 28%))',
    glow: { tone: 'var(--color-dim)', alphas: [30, 22, 12] },
  },
};

/**
 * Ореол — как `hexFilter` у гекса героя, только `box-shadow` вместо `drop-shadow`: карту не режет
 * `clip-path`. Первый слой — тёмная тень для отрыва от стола, дальше три слоя тона.
 */
export const frameGlow = ({ tone, alphas: [near, mid, far] }) =>
  [
    '0 calc(var(--spacing) * 2) calc(var(--spacing) * 5) rgba(0, 0, 0, 0.45)',
    `0 0 calc(var(--spacing) * 2) color-mix(in srgb, ${tone} ${near}%, transparent)`,
    `0 0 calc(var(--spacing) * 6) color-mix(in srgb, ${tone} ${mid}%, transparent)`,
    `0 0 calc(var(--spacing) * 16) color-mix(in srgb, ${tone} ${far}%, transparent)`,
  ].join(', ');
