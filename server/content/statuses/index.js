// Вид статуса: название, описание, картинка плашки, цвет. Правила (что запрещает, какие числа
// меняет) — в реестре движка `shared/constants/statuses.js`; новый статус заводится в обоих местах.
export const statuses = {
  frozen: {
    id: 'frozen',
    title: 'Заморозка',
    text: 'Не может перемещаться и телепортироваться.',
    art: 'frozen.webp',
    color: '#7dd3fc',
  },
  blinded: {
    id: 'blinded',
    title: 'Ослепление',
    text: 'Дальность атаки снижена до 1. Значения карт снижены на 1 (не ниже 0).',
    art: 'blinded.webp',
    color: '#c08a2e',
  },
};

export const STATUS_CONTENT_IDS = Object.keys(statuses);

export const statusInfo = id => statuses[String(id)] ?? null;

/** Файлы плашек, объявленные контентом: по этому списку маршрут картинок пускает запрос. */
export const statusArtFiles = () => new Set(Object.values(statuses).map(status => status.art));

export default statuses;
