<template>
  <div v-if="!loading" class="relative flex min-h-0 flex-1 gap-24 px-24">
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

    <HeroCard v-if="selectedCard" :hero="selectedCard" />
  </div>
</template>

<script setup>
import HeroFog from '~/components/molecules/heroes/HeroFog.vue';
import HeroCard from '~/components/organisms/heroes/HeroCard.vue';
import HeroGrid from '~/components/organisms/heroes/HeroGrid.vue';
import { useHeroPacks } from '~/composables/api/heroes.js';
import { useTerrains } from '~/composables/api/terrains.js';
import { heroCardModel } from '~/composables/ui/useHeroCardModel.js';
import { useLobbyBoot } from '~/composables/ui/useLobbyBoot';
import { usePagePending } from '~/composables/ui/usePagePending.js';
import { useSeoTitle } from '~/composables/ui/useSeoTitle';

useSeoTitle('Герои');

const route = useRoute();
const { ready, content, boot } = useLobbyBoot();
const { packs, load } = useHeroPacks();
const { palette: terrains } = useTerrains();

// демо-повторов нет: в сетке ровно те герои, что пришли из контента (эталоны в API не попадают)

const selectedKey = ref('');
// выбор игрока (клик по гексу) не перебиваем пересортировкой списка, когда догрузились паки
const userSelected = ref(false);
const showTopFog = ref(false);
const showBottomFog = ref(false);
const packsData = computed(() => packs.data.value ?? {});
// земли и их цвета — тоже контент: без палитры плашки героя подписаны «Неизвестная земля»;
// своим запросам страница сама говорит каркасу, что он ещё грузится (`usePagePending` → `ALoader`)
const ownPending = computed(() => packs.isPending.value || terrains.isPending.value);
const loading = computed(() => !ready.value || ownPending.value);

usePagePending('heroes', ownPending);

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
        color: pack?.color ?? null,
        cardBack: pack?.cardBack ?? null,
        num: pack?.num ?? null,
        limitHand: pack?.limitHand ?? null,
        limitActions: pack?.limitActions ?? null,
        portrait: face?.image ?? pack?.portrait ?? '',
        heroPortrait: pack?.portrait ?? '',
        hexPortrait: pack?.hexPortrait ?? '',
        fighters: pack?.fighters ?? [],
        skill: pack?.skill ?? null,
        items: pack?.items ?? [],
        terrainAffinity: pack?.terrainAffinity ?? [],
        statuses: pack?.statuses ?? [],
        cards: pack?.cards ?? [],
        tags: pack?.tags ?? [],
        tactics: pack?.tactics ?? null,
        difficulty: pack?.difficulty ?? null,
        locked: false,
      };
    })
    .sort(orderByNum),
);

const heroes = computed(() =>
  baseHeroes.value.map(hero => ({ ...hero, key: hero.id, locked: false })),
);

const selectedHero = computed(
  () => heroes.value.find(hero => hero.key === selectedKey.value) ?? null,
);

// Карточка живёт моделью (`useHeroCardModel`): те же компоненты рисуют и окно героя в партии
const selectedCard = computed(() => heroCardModel(selectedHero.value));

const selectHero = hero => {
  selectedKey.value = hero.key;
  userSelected.value = true;
};

const onFog = ({ top, bottom }) => {
  showTopFog.value = top;
  showBottomFog.value = bottom;
};

watch(
  heroes,
  list => {
    if (!list.length) return;
    if (userSelected.value && list.some(hero => hero.key === selectedKey.value)) return;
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
