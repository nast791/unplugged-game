<template>
  <section
    v-if="visibleOptions.length || hand"
    class="battle-frame rounded-10 backdrop-blur-12 w-full max-w-720 border-2 border-transparent px-20 py-14 shadow-2xl"
  >
    <div class="flex gap-14" :class="visibleOptions.length ? 'items-start' : 'items-center'">
      <Icon name="lucide:list-checks" class="text-gold-soft size-22 shrink-0" aria-hidden="true" />

      <div class="flex min-w-0 flex-1 flex-col gap-10">
        <template v-if="visibleOptions.length">
          <ul class="flex flex-col gap-4">
            <li v-for="option in visibleOptions" :key="option.id">
              <button
                type="button"
                class="flex w-full items-start gap-6 text-left disabled:cursor-not-allowed"
                :class="
                  option.disabled
                    ? 'text-dim'
                    : 'text-ink hover:text-gold-light cursor-pointer transition-colors'
                "
                :disabled="option.disabled"
                @click="onChoiceClick(option.id)"
              >
                <Icon
                  :name="markIcon(option)"
                  class="mt-[-1px] size-16 shrink-0"
                  :class="pickedSet.has(String(option.id)) && 'text-success'"
                  aria-hidden="true"
                />

                <span class="text-16 leading-1.1">{{ option.text }}</span>
              </button>
            </li>
          </ul>
        </template>

        <div v-if="hand" class="flex items-center justify-between gap-12">
          <span class="text-15 text-gold-light">{{ handStatus }}</span>

          <AButton
            data-hand-open
            variant="gold"
            class="h-46 min-w-160 px-16 py-10 text-18"
            @click="openHand"
          >
            {{ openLabel }}
          </AButton>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import AButton from '~/components/atoms/AButton.vue';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { handChoiceStatus } from '~/composables/game/useGameHelpers.js';
import { openModal } from '~/composables/ui/useModal.js';

const props = defineProps({
  // варианты свойства уже напечатаны в окне подсказок битвы: панель оставляет только руку
  hideOptions: { type: Boolean, default: false },
});

const { choiceEntries, choiceCount, choicePicked, choiceHand, choiceRequired, onChoiceClick } =
  useGameSession();

const CARD_ZONES = ['hand', 'deck', 'discard'];
const PLACE_NAMES = { hand: 'руки', deck: 'колоды', discard: 'сброса' };
const PLACE_LABELS = { hand: 'руку', deck: 'колоду', discard: 'сброс' };

// карты (рука, колода, сброс) идут окном с настоящими картами: строкой их не подписываем
const options = computed(() =>
  choiceEntries.value
    .filter(entry => !CARD_ZONES.includes(String(entry.zone ?? '')))
    .map(entry => ({
      id: String(entry.optionId),
      text: entry.title ?? String(entry.optionId),
      disabled: entry.disabled === true,
    })),
);
const visibleOptions = computed(() => (props.hideOptions ? [] : options.value));
const picked = choicePicked;
const pickedSet = computed(() => new Set((picked.value ?? []).map(String)));

const markIcon = option => {
  if (pickedSet.value.has(String(option.id))) return 'lucide:check';
  return choiceCount.value <= 1 ? 'lucide:circle' : 'lucide:square';
};

const hand = choiceHand;
const zone = computed(() => String(hand.value?.zone ?? 'hand'));
const openLabel = computed(() => `Открыть ${PLACE_LABELS[zone.value] ?? 'руку'}`);

const handStatus = computed(() =>
  handChoiceStatus({
    picked: picked.value.length,
    required: choiceRequired.value,
    count: choiceCount.value,
    place: PLACE_NAMES[zone.value] ?? 'руки',
  }),
);

const openHand = () => {
  const value = hand.value;
  if (!value) return undefined;
  return openModal('hand', { playerId: value.playerId, picking: true });
};
</script>
