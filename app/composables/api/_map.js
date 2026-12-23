export const API = {
  heroPacks: {
    route: '/api/content/heroes',
    key: ['hero-packs'],
    method: 'get',
  },
  hero: {
    route: id => `/api/content/heroes/${id}`,
    key: ['hero'],
    method: 'get',
  },
  terrains: {
    route: '/api/content/terrains',
    key: ['terrain-palette'],
    method: 'get',
  },
  statuses: {
    route: '/api/content/statuses',
    key: ['status-palette'],
    method: 'get',
  },
  backgrounds: {
    route: '/api/content/backgrounds',
    key: ['background-list'],
    method: 'get',
  },
  season: {
    route: '/api/content/season',
    key: ['season'],
    method: 'get',
  },
  tips: {
    route: '/api/content/tips',
    key: ['lobby-tips'],
    method: 'get',
  },
  profile: {
    route: '/api/profile',
    key: ['profile'],
    method: 'get',
  },
  profileAchievements: {
    route: '/api/profile/achievements',
    key: ['profile-achievements'],
    method: 'get',
  },
};

export default API;
