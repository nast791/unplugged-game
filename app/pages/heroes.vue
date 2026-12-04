<template>
  <div class="lobby-root bg-app text-ink relative flex h-full w-full flex-col overflow-hidden">
    <div class="lobby-backdrop pointer-events-none absolute inset-0" aria-hidden="true" />

    <ALoader v-if="loading" class="absolute inset-0 z-30" />

    <template v-else>
      <Header />

      <main class="relative z-10 flex min-h-0 flex-1 gap-24 px-24">
        <HeroFog :top="showTopFog" :bottom="showBottomFog" />

        <HeroGrid
          v-if="heroes.length"
          :heroes="heroes"
          :selected-key="selectedKey"
          @select="selectHero"
          @fog="onFog"
        />

        <p v-else class="text-dim flex flex-1 items-center justify-center text-center">
          Герои не загрузились — вернитесь в лобби и попробуйте ещё раз.
        </p>

        <HeroCard v-if="selectedHero" :hero="selectedHero" />
      </main>
    </template>
  </div>
</template>

<script setup>
import ALoader from '~/components/atoms/ALoader.vue';
import Header from '~/components/organisms/layout/Header.vue';
import HeroFog from '~/components/molecules/heroes/HeroFog.vue';
import HeroCard from '~/components/organisms/heroes/HeroCard.vue';
import HeroGrid from '~/components/organisms/heroes/HeroGrid.vue';
import { useHeroPacks } from '~/composables/api/heroes.js';
import { useTerrains } from '~/composables/api/terrains.js';
import { useLobbyBoot } from '~/composables/ui/useLobbyBoot';
import { useSeoTitle } from '~/composables/ui/useSeoTitle';

useSeoTitle('Герои');

const route = useRoute();
const { ready, content, boot } = useLobbyBoot();
const { packs, load } = useHeroPacks();
const { palette: terrains } = useTerrains();

// демо-повторы, пока героев мало: сетка должна прокручиваться
const DEMO_REPEAT = 12;

const selectedKey = ref('');
const showTopFog = ref(false);
const showBottomFog = ref(false);
const packsData = computed(() => packs.data.value ?? {});
// земли и их цвета — тоже контент: без палитры плашки героя подписаны «Неизвестная земля»
const loading = computed(() => !ready.value || packs.isPending.value || terrains.isPending.value);

/**
 * Порядок гексов задаёт сам герой: поле `num` в его `server/content/heroes/<id>/index.js`.
 * Герой без номера уходит в конец сетки и встаёт там по алфавиту.
 */
const orderByNum = (left, right) => {
  const leftNum = Number.isFinite(left.num) ? left.num : null;
  const rightNum = Number.isFinite(right.num) ? right.num : null;
  if (leftNum !== null && rightNum !== null && leftNum !== rightNum) return leftNum - rightNum;
  if (leftNum !== null && rightNum === null) return -1;
  if (leftNum === null && rightNum !== null) return 1;
  return String(left.name).localeCompare(String(right.name), 'ru');
};

const baseHeroes = computed(() =>
  (content.value?.heroes ?? [])
    .map(hero => {
      const pack = packsData.value[hero.id];
      const face = (pack?.fighters ?? []).find(fighter => fighter.type === 'hero');
      return {
        id: hero.id,
        name: pack?.name ?? hero.name,
        lore: pack?.lore ?? '',
        num: pack?.num ?? null,
        portrait: face?.image ?? pack?.portrait ?? '',
        heroPortrait: pack?.portrait ?? '',
        hexPortrait: pack?.hexPortrait ?? '',
        fighters: pack?.fighters ?? [],
        skill: pack?.skill ?? null,
        items: pack?.items ?? [],
        terrainAffinity: pack?.terrainAffinity ?? [],
        statuses: pack?.statuses ?? [],
        locked: false,
      };
    })
    .sort(orderByNum),
);

const heroes = computed(() => {
  const base = baseHeroes.value;
  if (!base.length) return [];
  return Array.from({ length: DEMO_REPEAT }, (_, copy) =>
    // первый герой каждого вида открыт, демо-повторы закрыты
    base.map(hero => ({ ...hero, key: `${hero.id}-${copy}`, locked: copy > 0 })),
  ).flat();
});

const selectedHero = computed(
  () => heroes.value.find(hero => hero.key === selectedKey.value) ?? null,
);

const selectHero = hero => {
  selectedKey.value = hero.key;
};

const onFog = ({ top, bottom }) => {
  showTopFog.value = top;
  showBottomFog.value = bottom;
};

watch(
  heroes,
  list => {
    if (!list.length) return;
    if (list.some(hero => hero.key === selectedKey.value)) return;
    const wanted = list.find(hero => hero.id === String(route.query.hero ?? ''));
    selectedKey.value = (wanted ?? list[0]).key;
  },
  { immediate: true },
);

onMounted(() => {
  boot();
  load();
});
</script>
