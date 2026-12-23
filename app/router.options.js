import routerWrapper from '~/layouts/routerWrapper.vue';

export default {
  routes: _routes => [
    {
      path: '',
      component: routerWrapper,
      meta: {},
      children: [
        {
          path: '',
          name: 'lobby',
          component: () => import('@/pages/lobby.vue'),
          meta: {
            seo: {
              title: 'Лобби',
            },
          },
        },
        {
          path: 'heroes',
          name: 'heroes',
          component: () => import('@/pages/heroes.vue'),
          meta: {
            seo: {
              title: 'Герои',
            },
          },
        },
        {
          path: 'achievements',
          name: 'achievements',
          component: () => import('@/pages/achievements.vue'),
          meta: {
            seo: {
              title: 'Достижения',
            },
          },
        },
        {
          path: 'game',
          name: 'game',
          component: () => import('@/pages/game.vue'),
          meta: {
            seo: {
              title: 'Партия',
            },
          },
        },
      ],
    },
  ],
};
