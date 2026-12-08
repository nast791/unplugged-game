<template>
  <article class="flex min-h-0 flex-col gap-16 lg:flex-row">
    <section class="flex w-full shrink-0 flex-col gap-12 lg:w-520">
      <div
        class="border-line rounded-6 relative flex min-h-240 flex-1 items-center justify-center overflow-hidden border-2"
        :style="{ '--hero-color': hero.color || 'var(--color-surface-2)' }"
      >
        <span class="absolute inset-0 bg-[var(--hero-color)]/20" />
        <APicture
          v-if="hero.portrait"
          provider="none"
          :src="hero.portrait"
          :alt="hero.name"
          :ui="{
            picture_root: 'relative block size-full rounded-0 bg-transparent',
            picture_img: 'size-full object-contain',
          }"
        />
        <Icon
          v-else
          :name="heroFace"
          class="size-160 text-[var(--hero-color)] opacity-90"
          aria-hidden="true"
        />
      </div>

      <div class="flex flex-col gap-4">
        <h1 class="text-28 font-semibold">{{ hero.name }}</h1>
        <p class="text-16 text-dim">
          {{ healthLine }}
          <template v-if="hero.terrainAffinity.length">
            · земли: {{ hero.terrainAffinity.map(terrainLabel).join(', ') }}
          </template>
        </p>
      </div>

      <div class="flex flex-wrap gap-8">
        <span
          v-for="fighter in hero.fighters"
          :key="`${fighter.type}-${fighter.id}`"
          class="border-line rounded-4 flex items-center gap-8 border-2 px-12 py-8"
        >
          <AAvatar
            :src="fighter.image || ''"
            :alt="fighter.name"
            :icon="fighter.image ? '' : faceOfFighter(fighter)"
            :ui="{ avatar_root: 'size-18 border-0', avatar_icon: 'size-18' }"
          />
          <span class="flex flex-col gap-2">
            <span class="text-16">
              {{ fighter.name }}<template v-if="fighter.count > 1"> ×{{ fighter.count }}</template>
            </span>
            <span class="text-16 text-dim lining-nums">
              {{ fighter.hp }} hp · шаг {{ fighter.move }} · удар {{ fighter.attackRange }}
            </span>
          </span>
        </span>
      </div>

      <div v-if="hero.items.length" class="flex flex-wrap gap-8">
        <ATooltip
          v-for="item in hero.items"
          :key="item.id"
          :text="TOOLTIPS.heroDetails.item({ description: item.description })"
        >
          <span class="border-line rounded-4 flex items-center gap-8 border-2 px-12 py-8">
            <APicture
              v-if="itemView(item).kind === 'image' && itemView(item).src"
              :src="itemView(item).src"
              provider="none"
              preset="heroArt"
              alt=""
              class="size-18 object-contain"
              aria-hidden="true"
            />

            <Icon
              v-else
              :name="itemView(item).src || 'lucide:shield'"
              class="text-dim size-18"
              aria-hidden="true"
            />
            <span class="text-16"
              >{{ item.name }}<template v-if="item.count > 1"> ×{{ item.count }}</template></span
            >
          </span>
        </ATooltip>
      </div>
    </section>

    <section class="flex min-h-0 flex-1 flex-col gap-16 lg:overflow-y-auto lg:pr-8">
      <section v-if="hero.skill" class="border-line rounded-6 flex flex-col gap-8 border-2 p-16">
        <h2 class="text-18 font-semibold">{{ hero.skill.title }}</h2>
        <p class="text-16 leading-[1.4]">{{ hero.skill.text }}</p>
      </section>

      <section v-if="hero.items.length" class="flex flex-col gap-8">
        <h2 class="text-18 font-semibold">Предметы</h2>
        <p v-for="item in hero.items" :key="`item-${item.id}`" class="text-16 text-dim">
          <span class="text-ink">{{ item.name }}</span>
          <template v-if="item.count > 1"> ×{{ item.count }}</template>
          <template v-if="stateLabels(item).length">
            · {{ stateLabels(item).join(' / ') }}</template
          >
          <template v-if="item.description"> · {{ item.description }}</template>
        </p>
      </section>

      <section class="flex flex-col gap-8">
        <h2 class="text-18 font-semibold">Карты</h2>
        <div class="grid gap-8 xl:grid-cols-2">
          <article
            v-for="card in hero.cards"
            :key="card.id"
            class="border-line rounded-4 flex flex-col gap-4 border-2 px-12 py-8"
          >
            <span class="flex items-baseline gap-8">
              <span class="text-18 font-medium">{{ card.name }}</span>
              <span class="text-16 text-dim">{{ cardType(card.type).label }}</span>
              <span class="text-16 text-dim ml-auto lining-nums">
                {{ card.value }}<template v-if="card.bonus"> ·+{{ card.bonus }}</template> · ×{{
                  card.quantity
                }}
              </span>
            </span>
            <CardText :text="card.text" tone="page" />
            <span v-if="card.fighter" class="text-16 text-dim">{{
              fighterName(card.fighter)
            }}</span>
          </article>
        </div>
      </section>
    </section>
  </article>
</template>

<script setup>
import AAvatar from '~/components/atoms/AAvatar.vue';
import APicture from '~/components/atoms/APicture.vue';
import ATooltip from '~/components/atoms/ATooltip.vue';
import CardText from '~/components/molecules/game/cards/CardText.vue';
import { cardType } from '~/constants/cards.js';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useTerrains } from '~/composables/api/terrains.js';
import { itemStateView } from '~/composables/game/useGameHelpers.js';

const FACES = {
  'anubis': 'lucide:scale',
  'amat': 'lucide:paw-print',
  'dorothy': 'lucide:footprints',
  'toto': 'lucide:dog',
  'ifrit': 'lucide:flame',
  'ash': 'lucide:cloud',
  'medusa': 'lucide:eye',
  'harpies': 'lucide:feather',
  'snow-queen': 'lucide:snowflake',
  'crow': 'lucide:bird',
};

const fighterFace = fighter =>
  FACES[String(fighter?.group ?? fighter?.id ?? '')] ?? 'lucide:shield';

const props = defineProps({
  hero: { type: Object, required: true },
});

const { nameOf } = useTerrains();

const healthLine = computed(() => {
  const heroFighter = props.hero.fighters.find(fighter => fighter.type === 'hero');
  return heroFighter ? `${heroFighter.hp} hp` : 'герой без числа здоровья';
});

const heroFace = computed(() => fighterFace({ id: props.hero.id }));
const faceOfFighter = fighter => fighterFace(fighter);

const itemView = item => itemStateView(item);
const stateLabels = item =>
  (item?.states ?? []).map(state => String(state?.label ?? '').trim()).filter(Boolean);

const terrainLabel = terrain => nameOf(terrain);
const fighterName = id => props.hero.fighters.find(fighter => fighter.id === id)?.name ?? id;
</script>
