import { ACHIEVEMENT_STATUSES } from '#shared/constants/achievements.js';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

export const formatAchievementDate = value => {
  const raw = String(value ?? '');
  const match = ISO_DATE.exec(raw);
  if (match) return `${match[3]}.${match[2]}.${match[1]}`;
  const date = new Date(raw);
  return raw && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('ru-RU') : raw;
};

export const achievementPercent = achievement => {
  const target = Number(achievement?.counter?.target) || 0;
  if (target <= 0) return 0;
  const current = Math.max(0, Number(achievement?.counter?.current) || 0);
  return Math.min(100, Math.round((current / target) * 100));
};

// Последнее выполненное достижение подсвечиваем, как самую свежую награду.
export const latestCompletedAchievementId = items => {
  const completed = (items ?? []).filter(
    item => item?.status === ACHIEVEMENT_STATUSES.completed && item.completedAt,
  );
  if (!completed.length) return '';
  return completed.reduce((latest, item) =>
    Date.parse(item.completedAt) > Date.parse(latest.completedAt) ? item : latest,
  ).id;
};
