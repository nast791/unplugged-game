<template>
  <div class="flex flex-col gap-16" :data-stats-hero="props.entry.playerId">
    <div class="finish-panel rounded-8 flex items-center justify-between gap-24 p-24">
      <p class="text-22 text-ink leading-[1.25]">{{ stateLine }}</p>

      <span
        v-if="props.place != null"
        class="finish-pill text-22 text-cream shrink-0 px-20 py-8 leading-none font-medium"
      >
        {{ HINTS.results.seat({ seat: props.place }) }}
      </span>
    </div>

    <div class="grid grid-cols-2 gap-16">
      <div class="finish-panel rounded-8 flex flex-col gap-24 p-24">
        <div class="flex flex-col gap-16">
          <h3 class="text-24 text-cream leading-none font-normal tracking-[0.08em] uppercase">
            {{ HINTS.results.sectionCombat() }}
          </h3>

          <ul class="text-22 text-ink flex flex-col gap-10 leading-[1.3]">
            <li>{{ HINTS.results.damage({ dealt: count('damageDealt'), taken: count('damageTaken') }) }}</li>
            <li>{{ HINTS.results.combats({ won: count('combatsWon'), lost: count('combatsLost') }) }}</li>
            <li>{{ HINTS.results.kills({ heroes: count('heroKills'), assistants: assistantKills }) }}</li>
            <li class="flex flex-wrap items-center gap-x-10">
              <span>{{ HINTS.results.maxStrike({ value: count('maxAttackDamage') }) }}</span>
              <span class="text-dim">·</span>
              <span>{{ HINTS.results.maxReceived({ value: count('maxDamageTakenBattle') }) }}</span>
            </li>
          </ul>
        </div>

        <span class="party-menu-divider h-px w-full" aria-hidden="true" />

        <div class="flex flex-col gap-16">
          <h3 class="text-24 text-cream leading-none font-normal tracking-[0.08em] uppercase">
            {{ HINTS.results.sectionDeck() }}
          </h3>

          <ul class="text-22 text-ink flex flex-col gap-10 leading-[1.3]">
            <li>
              {{
                HINTS.results.cardsSummary({
                  played: count('cardsPlayed'),
                  discarded: count('cardsDiscarded'),
                  left: props.entry.deckLeft ?? 0,
                })
              }}
            </li>
            <li>
              {{
                HINTS.results.cardTypes({
                  attack: count('cardsPlayedAttack'),
                  defense: count('cardsPlayedDefense'),
                  hybrid: count('cardsPlayedHybrid'),
                  effect: count('cardsPlayedEffect'),
                })
              }}
            </li>
            <li v-if="bestCard" class="flex items-center gap-10">
              <Icon
                :name="cardType(bestCard.type).icon"
                class="size-24 shrink-0"
                :class="cardType(bestCard.type).tone"
                aria-hidden="true"
              />
              <span>
                {{
                  HINTS.results.bestCardShort({
                    title: bestCard.title,
                    value: bestCard.value,
                    kind: bestCard.kind,
                  })
                }}
              </span>
            </li>
            <li v-else>{{ HINTS.results.bestCardShort() }}</li>
          </ul>
        </div>
      </div>

      <div class="finish-panel rounded-8 flex flex-col gap-24 p-24">
        <div class="flex flex-col gap-16">
          <h3 class="text-24 text-cream leading-none font-normal tracking-[0.08em] uppercase">
            {{ HINTS.results.sectionField() }}
          </h3>

          <ul class="text-22 text-ink flex flex-col gap-10 leading-[1.3]">
            <li>
              {{
                HINTS.results.fieldMovement({
                  cells: count('cellsMoved'),
                  maneuvers: count('maneuvers'),
                })
              }}
            </li>
            <li>{{ HINTS.results.terrainsVisited({ names: terrainNames }) }}</li>
            <li>
              {{
                HINTS.results.statusesSummary({
                  applied: appliedCount,
                  received: receivedCount,
                  appliedNames,
                  receivedNames,
                })
              }}
            </li>
          </ul>
        </div>

        <span class="party-menu-divider h-px w-full" aria-hidden="true" />

        <div class="flex flex-col gap-16">
          <h3 class="text-24 text-cream leading-none font-normal tracking-[0.08em] uppercase">
            {{ HINTS.results.sectionAchievements() }}
          </h3>

          <p v-if="props.ongoing" class="text-20 text-dim leading-[1.25]">
            {{ HINTS.results.achievementsUnavailable() }}
          </p>
          <p v-else-if="!achievements.length" class="text-20 text-dim leading-[1.25]">
            {{ HINTS.results.achievementsNone() }}
          </p>
          <ul v-else class="flex flex-col gap-24">
            <li
              v-for="achievement in achievements"
              :key="achievement.id"
              class="flex items-center gap-16"
              data-stats-achievement
            >
              <div class="flex w-360 shrink-0 items-center">
                <span class="achievement-frame min-w-180 shrink-0">
                  <span class="achievement-frame__body text-22 leading-none font-medium whitespace-nowrap">
                    {{ achievementTitle(achievement) }}
                  </span>
                </span>
              </div>
              <span class="text-20 text-dim leading-[1.25]">{{ achievementText(achievement) }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// Вкладка героя в окне итогов партии
import { ACHIEVEMENT_TEXTS, HINTS } from '#shared/constants/hints.js';
import { cardType } from '~/constants/cards.js';
import { useStatuses } from '~/composables/api/statuses.js';
import { useTerrains } from '~/composables/api/terrains.js';

const props = defineProps({
  entry: { type: Object, required: true },
  stateText: { type: String, default: '' },
  place: { type: Number, default: null },
  ongoing: { type: Boolean, default: false },
  achievements: { type: Array, default: () => [] },
});

const { statusOf } = useStatuses();
const { nameOf } = useTerrains();

const count = key => Number(props.entry?.stats?.[key]) || 0;

// `kills` — все убитые фигуры (герой + помощники), `heroKills` — только герои. Разница — помощники,
// включая тех, кто ушёл с поля вместе с павшим героем (движок добавляет их в тот же счётчик).
const assistantKills = computed(() => Math.max(0, count('kills') - count('heroKills')));

const lowerFirst = value => {
  const text = String(value ?? '');
  return text ? `${text.charAt(0).toLowerCase()}${text.slice(1)}` : '';
};

const uniqueNames = (ids, resolve) =>
  [...new Set((ids ?? []).map(String))]
    .map(id => lowerFirst(resolve(id)))
    .filter(Boolean);

const terrainNames = computed(() =>
  uniqueNames(props.entry?.visitedTerrains ?? [], id => nameOf(id)),
);

const statusCount = counts =>
  Object.values(counts ?? {}).reduce((total, value) => total + (Number(value) || 0), 0);

const appliedNames = computed(() =>
  uniqueNames(Object.keys(props.entry?.statusesApplied ?? {}), id => statusOf(id)?.title ?? id),
);

const receivedNames = computed(() =>
  uniqueNames(Object.keys(props.entry?.statusesReceived ?? {}), id => statusOf(id)?.title ?? id),
);

const appliedCount = computed(() => statusCount(props.entry?.statusesApplied));
const receivedCount = computed(() => statusCount(props.entry?.statusesReceived));

const bestCard = computed(() => props.entry?.bestCard ?? null);

const stateLine = computed(
  () =>
    `${props.stateText} · ${HINTS.results.health({ hp: props.entry?.hp, maxHp: props.entry?.maxHp })}`,
);

const achievements = computed(() => (props.achievements ?? []).slice(0, 3));

const achievementTitle = achievement => ACHIEVEMENT_TEXTS[achievement?.id]?.title ?? '';

const achievementText = achievement => {
  const info = ACHIEVEMENT_TEXTS[achievement?.id];
  if (!info) return '';
  const context = { ...achievement };
  if (achievement.id === 'terrainMaster') {
    context.terrainName = lowerFirst(nameOf(achievement.terrain));
  }
  return info.text(context);
};
</script>
