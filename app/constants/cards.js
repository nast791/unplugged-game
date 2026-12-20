import { TOOLTIPS } from '~/constants/tooltips.js';

export const CARD_TYPES = {
  attack: {
    label: 'Атака',
    icon: 'lucide:swords',
    tone: 'text-brick',
    plate: 'bg-gradient-to-b from-[#B82739] to-[#C62C3D]',
  },
  defense: {
    label: 'Защита',
    icon: 'lucide:shield',
    tone: 'text-info',
    plate: 'bg-gradient-to-b from-[#2A8AAC] to-[#37A0BE]',
  },
  hybrid: {
    label: 'Гибрид',
    icon: 'lucide:shuffle',
    tone: 'text-violet',
    plate: 'bg-gradient-to-b from-[#7E57BD] to-[#8A54BD]',
  },
  effect: {
    label: 'Эффект',
    icon: 'game-icons:magic-palm',
    tone: 'text-accent',
    plate: 'bg-gradient-to-b from-[#F69662] to-[#F89F6C]',
  },
};

/** Цвета лейблов по типам: из них же строится градиентная обводка карты в колоде героя. */
export const CARD_TYPE_COLORS = {
  attack: { light: '#B82739', deep: '#C62C3D' },
  defense: { light: '#2A8AAC', deep: '#37A0BE' },
  hybrid: { light: '#7E57BD', deep: '#8A54BD' },
  effect: { light: '#F69662', deep: '#F89F6C' },
};

export const CARD_TYPE_ORDER = ['attack', 'defense', 'hybrid', 'effect'];

export const CARD_MOMENT_PREFIXES = [
  { moment: 'immediately', keys: ['МГНОВЕННО'] },
  { moment: 'duringCombat', keys: ['ВО ВРЕМЯ БИТВЫ'] },
  { moment: 'afterCombat', keys: ['ПОСЛЕ БИТВЫ'] },
  { moment: 'turnStart', keys: ['НАЧАЛО ХОДА'] },
  { moment: 'turnEnd', keys: ['КОНЕЦ ХОДА'] },
];

// Опции свойства («Помилование», «Наказание» у Анубиса) — части текста, а не выбор игрока: их нельзя
// нажать, поэтому клиент рисует их строкой с подписью, а не списком опций окна выбора.
export const CARD_TEXT_OPTION_LABELS = ['Помилование', 'Наказание'];

// Метки карты (`card.tags`) — значок на плашке значения: у весов суд, у осколка ресурс героя.
export const CARD_TAGS = {
  scales: { icon: 'lucide:scale', tooltip: TOOLTIPS.card.scales },
  shard: { icon: 'lucide:snowflake', tooltip: TOOLTIPS.card.shard },
};

export const cardTagMarks = tags =>
  (tags ?? [])
    .map(String)
    .map(tag => ({ tag, ...CARD_TAGS[tag] }))
    .filter(mark => Boolean(mark.icon));

export const cardType = type =>
  CARD_TYPES[String(type)] ?? {
    label: String(type ?? ''),
    icon: 'lucide:circle-help',
    tone: 'text-dim',
    plate: 'bg-surface-2',
  };

export default CARD_TYPES;
