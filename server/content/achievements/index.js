// Каталог достижений: title/description/image — для интерфейса, progress — правило выполнения:
// сколько накопить по метрике stat. showCounter — показывать ли полосу и число игроку.
// requires — id предыдущего достижения, reward.title — титул за выполнение.
export const achievements = [
  {
    id: 'shop-hero',
    title: 'Новый союзник',
    description: 'Куплен 1 герой в магазине',
    image: 'shop-hero.webp',
    progress: { stat: 'heroesBought', target: 1 },
    showCounter: false,
    reward: { currency: 500, title: null },
    requires: null,
  },
  {
    id: 'campaign-chapter-1',
    title: 'Сквозь ураган',
    description: 'Пройдена 1 глава кампании',
    image: 'campaign-chapter-1.webp',
    progress: { stat: 'campaignChaptersCompleted', target: 1 },
    showCounter: false,
    reward: { currency: 300, title: null },
    requires: null,
  },
  {
    id: 'duel-veteran',
    title: 'Ветеран дуэлей',
    description: 'Сыграно 500 партий 1 против 1 (дуэль)',
    image: 'duel-veteran.webp',
    progress: { stat: 'duelsPlayed', target: 500 },
    showCounter: true,
    reward: { currency: 250, title: 'Дуэлянт' },
    requires: null,
  },
  {
    id: 'team-veteran',
    title: 'Плечом к плечу',
    description: 'Сыграно 150 командных игр',
    image: 'team-veteran.webp',
    progress: { stat: 'teamGamesPlayed', target: 150 },
    showCounter: true,
    reward: { currency: 150, title: null },
    requires: null,
  },
  {
    id: 'arena-star',
    title: 'Звезда арены',
    description: 'Получено 35 разных достижений героев',
    image: 'arena-star.webp',
    progress: { stat: 'battleHeroAchievements', target: 35 },
    showCounter: true,
    reward: { currency: 500, title: null },
    requires: null,
  },
];

export const achievementsById = Object.fromEntries(
  achievements.map(achievement => [achievement.id, achievement]),
);

export const achievementById = id => achievementsById[String(id ?? '')] ?? null;

export const achievementImageFiles = () => new Set(achievements.map(item => item.image));

export default achievements;
