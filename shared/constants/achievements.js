// id фильтров общий для клиента и сервера, подписи нужны только клиенту
export const ACHIEVEMENT_FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'completed', label: 'Выполненные' },
  { id: 'incomplete', label: 'Невыполненные' },
];

export const ACHIEVEMENT_FILTER_IDS = ACHIEVEMENT_FILTERS.map(filter => filter.id);

export const DEFAULT_ACHIEVEMENT_FILTER = 'all';

export const ACHIEVEMENT_STATUSES = {
  completed: 'completed',
  incomplete: 'incomplete',
};

export default { ACHIEVEMENT_FILTERS, ACHIEVEMENT_FILTER_IDS, ACHIEVEMENT_STATUSES };
