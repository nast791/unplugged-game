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
          name: 'index',
          component: () => import('@/pages/index.vue'),
          meta: {
            seo: {
              title: 'UnPlugged: Лобби',
            },
          },
        },
        {
          path: 'heroes',
          name: 'heroes',
          component: () => import('@/pages/heroes.vue'),
          meta: {
            seo: {
              title: 'UnPlugged: Герои',
            },
          },
        },
        {
          path: 'game',
          name: 'game',
          component: () => import('@/pages/game.vue'),
          meta: {
            seo: {
              title: 'UnPlugged: Партия',
            },
          },
        },
      ],
    },
  ],
};
