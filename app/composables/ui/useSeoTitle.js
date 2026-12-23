const SEO_TITLE_KEY = 'seo:title';

export const seoTitleOf = (routeTitle, override = '') =>
  String(override ?? '').trim() || String(routeTitle ?? '').trim();

const emptyOverride = () => ({ routeName: '', title: '' });

export const useRouteSeoTitle = fallback => {
  const route = useRoute();
  const override = useState(SEO_TITLE_KEY, emptyOverride);
  const routeName = computed(() => String(route.name ?? ''));
  const title = computed(() => {
    const dynamic = override.value.routeName === routeName.value ? override.value.title : '';
    return seoTitleOf(route.meta?.seo?.title, dynamic) || fallback;
  });

  useHead({ title: () => title.value });
};

export const useSeoTitle = title => {
  const route = useRoute();
  const override = useState(SEO_TITLE_KEY, emptyOverride);
  const value = computed(() =>
    String((typeof title === 'function' ? title() : unref(title)) ?? '').trim(),
  );

  watch(
    value,
    next => {
      override.value = { routeName: String(route.name ?? ''), title: next };
    },
    { immediate: true },
  );

  onScopeDispose(() => {
    const sameRoute = override.value.routeName === String(route.name ?? '');
    if (sameRoute && override.value.title === value.value) {
      override.value = emptyOverride();
    }
  });
};
