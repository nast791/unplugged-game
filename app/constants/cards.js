import { TOOLTIPS } from '~/constants/tooltips.js';

export const CARD_TYPES = {
  attack: { label: 'Атака', icon: 'lucide:swords', plate: 'bg-danger' },
  defense: { label: 'Защита', icon: 'lucide:shield', plate: 'bg-info' },
  hybrid: { label: 'Гибрид', icon: 'lucide:shuffle', plate: 'bg-violet' },
  effect: { label: 'Эффект', icon: 'game-icons:magic-palm', plate: 'bg-[#FFA05C]' },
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
    plate: 'bg-surface-2',
  };

export default CARD_TYPES;
