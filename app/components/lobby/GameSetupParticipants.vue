<template>
  <div class="flex min-w-0 flex-col gap-16">
    <div class="flex items-center gap-8">
      <h3 class="text-20 text-ink">Участники и порядок хода</h3>
      <AHelp
        :text="TOOLTIPS.gameSetup.participants()"
        label="Подсказка: участники и порядок хода"
      />
    </div>

    <div class="flex flex-col gap-10">
      <GameSetupParticipantRow
        v-for="(slot, index) in props.slots"
        :key="slot.id"
        :slot="slot"
        :index="index"
        :slots="props.slots"
        :heroes="props.heroes"
        :controls="props.controls"
        :can-remove="props.canRemove"
        :random-heroes="props.randomHeroes"
        :random-places="props.randomPlaces"
        :teams="props.teams"
        :dragging-index="props.draggingIndex"
        :over-index="props.overIndex"
        :target-props="props.targetProps"
        :handle-props="props.handleProps"
        @move="onMove"
        @remove="onRemove"
      />

      <ASelect
        v-if="adding"
        ref="addSelect"
        :model-value="pendingHeroId"
        :options="heroOptions(props.slots.length)"
        placeholder="Выберите героя"
        aria-label="Герой нового места"
        @update:model-value="onNewHero"
      />

      <AButton
        v-else-if="props.canAdd"
        variant="ghost"
        class="rounded-6 border-line w-full border-2 border-dashed py-10 text-16"
        @click="startAdd"
      >
        <Icon name="lucide:plus" class="size-16" aria-hidden="true" />
        Добавить место
      </AButton>
    </div>
  </div>
</template>

<script setup>
// Форма выбора участников и их порядка в партии
import AButton from '~/components/atoms/AButton.vue';
import AHelp from '~/components/atoms/AHelp.vue';
import ASelect from '~/components/atoms/ASelect.vue';
import GameSetupParticipantRow from '~/components/lobby/GameSetupParticipantRow.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useHeroPacks } from '~/composables/api/heroes.js';
import { useGameSetupHeroes } from '~/composables/lobby/useGameSetupHeroes.js';

const props = defineProps({
  slots: { type: Array, default: () => [] },
  heroes: { type: Array, default: () => [] },
  controls: { type: Array, default: () => [] },
  canAdd: { type: Boolean, default: false },
  canRemove: { type: Boolean, default: false },
  randomHeroes: { type: Boolean, default: false },
  randomPlaces: { type: Boolean, default: false },
  teams: { type: Boolean, default: false },
  draggingIndex: { type: Number, default: -1 },
  overIndex: { type: Number, default: -1 },
  targetProps: { type: Function, required: true },
  handleProps: { type: Function, required: true },
});

const emit = defineEmits(['add', 'remove', 'move']);

const { load: loadHeroPacks } = useHeroPacks();
const { heroOptions } = useGameSetupHeroes({
  heroes: () => props.heroes,
  slots: () => props.slots,
});

const adding = ref(false);
const pendingHeroId = ref(undefined);
const addSelect = ref(null);

const startAdd = async () => {
  if (!props.canAdd) return;
  if (props.randomHeroes) {
    emit('add');
    return;
  }
  pendingHeroId.value = undefined;
  adding.value = true;
  await nextTick();
  addSelect.value?.open?.();
};

const onNewHero = value => {
  if (value == null) return;
  emit('add', value);
  adding.value = false;
  pendingHeroId.value = undefined;
};

const onMove = (from, step) => emit('move', from, step);
const onRemove = index => emit('remove', index);

onMounted(() => {
  loadHeroPacks().catch(() => {});
});
</script>
