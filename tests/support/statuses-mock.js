import { ref } from 'vue';
import { statuses } from '../../server/content/statuses/index.js';

// Палитра статусов без сети — та же форма, что отдаёт `/api/content/statuses`.
export const statusPalette = () =>
  Object.fromEntries(
    Object.entries(statuses).map(([id, status]) => [
      id,
      {
        id,
        title: status.title,
        text: status.text,
        art: `/api/content/statuses/images/${status.art}`,
        color: status.color,
      },
    ]),
  );

export const useStatusesMock = () => {
  const data = ref(statusPalette());
  const entryOf = id => data.value[String(id ?? '')] ?? null;
  return {
    palette: { data },
    statusOf: id => entryOf(id),
  };
};

export default useStatusesMock;
