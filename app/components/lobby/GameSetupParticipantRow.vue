<template>
  <div
    v-bind="props.targetProps(props.index)"
    class="rounded-6 border-2 participant-card relative flex flex-wrap items-center gap-10 px-12 py-10 transition-colors"
    :class="rowClass"
    :style="rowStyle"
  >
    <span
      v-if="props.teams"
      class="text-10 pointer-events-none absolute top-4 right-4 font-semibold tracking-[0.08em] uppercase"
      :style="{ color: teamColorOf(props.index) }"
    >
      Команда {{ teamOf(props.index) }}
    </span>

    <GameSetupHero
      :slot="props.slot"
      :index="props.index"
      :heroes="props.heroes"
      :slots="props.slots"
      :random-heroes="props.randomHeroes"
    />

    <div class="flex flex-wrap items-center gap-8">
      <ARadioGroup
        :model-value="props.slot.control"
        :options="props.controls"
        :item-ui="{
          radio_item: 'gap-6 text-15 data-[state=checked]:text-gold-light',
          radio_control: 'size-17',
          radio_indicator: 'size-8',
        }"
        @update:model-value="setControl"
      />

      <div class="flex items-center gap-2">
        <div class="flex flex-col">
          <AButton
            icon
            variant="ghost"
            class="px-4 py-0"
            :disabled="props.randomPlaces || props.index === 0"
            :aria-label="`Поднять место ${props.index + 1} выше`"
            @click="emit('move', props.index, -1)"
          >
            <Icon name="lucide:arrow-up" class="size-14" aria-hidden="true" />
          </AButton>

          <AButton
            icon
            variant="ghost"
            class="px-4 py-0"
            :disabled="props.randomPlaces || props.index === props.slots.length - 1"
            :aria-label="`Опустить место ${props.index + 1} ниже`"
            @click="emit('move', props.index, 1)"
          >
            <Icon name="lucide:arrow-down" class="size-14" aria-hidden="true" />
          </AButton>
        </div>

        <AButton
          v-bind="props.handleProps(props.index)"
          data-sortable-handle
          icon
          variant="ghost"
          tabindex="-1"
          aria-hidden="true"
          class="px-4 py-4"
          :class="
            props.randomPlaces
              ? 'cursor-not-allowed opacity-40'
              : 'cursor-grab touch-none active:cursor-grabbing'
          "
        >
          <Icon name="lucide:grip-vertical" class="size-16" />
        </AButton>

        <AButton
          v-if="props.canRemove"
          icon
          variant="ghost"
          class="text-dim hover:text-brick px-4 py-4"
          :aria-label="`Убрать место ${props.index + 1}`"
          @click="emit('remove', props.index)"
        >
          <Icon name="lucide:trash-2" class="size-14" aria-hidden="true" />
        </AButton>
      </div>
    </div>
  </div>
</template>

<script setup>
// Строка участника в настройке партии
import AButton from '~/components/atoms/AButton.vue';
import ARadioGroup from '~/components/atoms/ARadioGroup.vue';
import GameSetupHero from '~/components/lobby/GameSetupHero.vue';
import { useGameSetupHeroes } from '~/composables/lobby/useGameSetupHeroes.js';

const props = defineProps({
  slot: { type: Object, required: true },
  index: { type: Number, required: true },
  slots: { type: Array, default: () => [] },
  heroes: { type: Array, default: () => [] },
  controls: { type: Array, default: () => [] },
  canRemove: { type: Boolean, default: false },
  randomHeroes: { type: Boolean, default: false },
  randomPlaces: { type: Boolean, default: false },
  teams: { type: Boolean, default: false },
  draggingIndex: { type: Number, default: -1 },
  overIndex: { type: Number, default: -1 },
  targetProps: { type: Function, required: true },
  handleProps: { type: Function, required: true },
});

const emit = defineEmits(['move', 'remove']);

const { teamOf, teamColorOf } = useGameSetupHeroes({
  heroes: () => props.heroes,
  slots: () => props.slots,
});

const setControl = value => {
  props.slot.control = String(value);
};

const rowClass = computed(() => {
  if (props.draggingIndex === props.index) return 'participant-card--drag';
  if (props.overIndex === props.index) return 'participant-card--over';
  return '';
});

const rowStyle = computed(() => {
  if (!props.teams) return undefined;
  if (props.draggingIndex === props.index || props.overIndex === props.index) return undefined;
  return { '--participant-border': teamColorOf(props.index) };
});
</script>
