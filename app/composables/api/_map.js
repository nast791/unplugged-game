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
};

export default API;
