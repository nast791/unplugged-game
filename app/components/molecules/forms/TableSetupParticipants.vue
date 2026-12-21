<template>
  <div class="flex min-w-0 flex-col gap-16">
    <div class="flex items-center gap-8">
      <h3 class="text-20 text-ink">Участники и порядок хода</h3>
      <AHelp
        :text="TOOLTIPS.tableSetup.participants()"
        label="Подсказка: участники и порядок хода"
      />
    </div>

    <div class="flex flex-col gap-10">
      <div
        v-for="(slot, index) in props.slots"
        :key="slot.id"
        v-bind="props.targetProps(index)"
        class="rounded-6 border-2 participant-card relative flex flex-wrap items-center gap-10 px-12 py-10 transition-colors"
        :class="rowClass(index)"
        :style="rowStyle(index)"
      >
        <span
          v-if="props.teams"
          class="text-10 pointer-events-none absolute top-4 right-4 font-semibold tracking-[0.08em] uppercase"
          :style="{ color: teamColorOf(index) }"
        >
          Команда {{ teamOf(index) }}
        </span>
        <div v-if="props.randomHeroes" class="flex min-w-0 flex-1 items-center gap-10">
          <AHexagon
            preset="hexagon"
            class="h-90 w-104 shrink-0"
            :ui="{
              hexagon_frame: 'bg-gradient-to-b from-gray via-line to-app',
              hexagon_body: 'inset-2',
            }"
            :style="{
              filter:
                'drop-shadow(0 0 calc(var(--spacing) * 1) color-mix(in srgb, var(--color-white) 18%, transparent)) drop-shadow(0 0 calc(var(--spacing) * 5) color-mix(in srgb, var(--color-dim) 10%, transparent))',
            }"
            aria-hidden="true"
          >
            <span
              class="flex size-full items-center justify-center"
              :style="{ background: HEX_PLATE_GRADIENT }"
            >
              <Icon name="lucide:dices" class="text-dim size-24!" />
            </span>
          </AHexagon>
          <span class="text-16 text-ink">Случайный герой</span>
        </div>

        <div v-else class="min-w-0 flex-1">
          <ASelect
            v-model="slot.heroId"
            :ui="{
              select_trigger:
                'flex w-fit max-w-full min-w-0 items-center border-0! bg-transparent px-0 py-0 text-left text-ink hover:text-gold-light',
            }"
            :options="heroOptions(index)"
            :aria-label="`Герой места ${index + 1}`"
          >
            <template #trigger>
              <span class="flex min-w-0 items-center gap-10">
                <span class="relative block h-90 w-104 shrink-0">
                  <AHexagon
                    preset="hexagon"
                    class="size-full pointer-events-none"
                    :ui="{
                      hexagon_frame: 'bg-gradient-to-b from-gray via-line to-app',
                      hexagon_body: 'inset-2',
                    }"
                    :style="{
                      filter:
                        'drop-shadow(0 0 calc(var(--spacing) * 1) color-mix(in srgb, var(--color-white) 18%, transparent)) drop-shadow(0 0 calc(var(--spacing) * 5) color-mix(in srgb, var(--color-dim) 10%, transparent))',
                    }"
                    aria-hidden="true"
                  >
                    <span class="block size-full" :style="{ background: HEX_PLATE_GRADIENT }" />
                  </AHexagon>

                  <APicture
                    v-if="heroArt(slot.heroId)"
                    :src="heroArt(slot.heroId)"
                    provider="none"
                    :alt="currentHero(slot.heroId)?.name ?? ''"
                    class="pointer-events-none absolute -inset-4 z-10"
                    :ui="{
                      picture_root: 'relative block overflow-visible rounded-none! bg-transparent',
                      picture_img: 'size-full object-contain scale-110',
                    }"
                    :style="{
                      clipPath:
                        'polygon(0 0, 100% 0, 94.64% 50%, 72.32% 93.88%, 27.68% 93.88%, 5.36% 50%, 0 50%)',
                    }"
                  />
                  <span
                    v-else
                    class="text-22 text-ink pointer-events-none absolute inset-0 z-10 flex items-center justify-center font-semibold"
                  >
                    {{ heroInitial(slot.heroId) }}
                  </span>
                </span>

                <span class="flex min-w-0 flex-col gap-2">
                  <span class="text-18 text-ink truncate font-medium">
                    {{ currentHero(slot.heroId)?.name ?? '' }}
                  </span>
                  <span
                    v-if="healthOf(slot.heroId)"
                    class="text-14 text-dim flex items-center gap-4"
                  >
                    <Icon
                      name="mdi:heart"
                      class="text-dim size-16 shrink-0"
                      aria-hidden="true"
                    />
                    {{ healthOf(slot.heroId) }} HP
                  </span>
                </span>
              </span>
            </template>
          </ASelect>
        </div>

        <div class="flex flex-wrap items-center gap-8">
          <ARadioGroup
            :model-value="slot.control"
            :options="props.controls"
            :item-ui="{
              radio_item: 'gap-6 text-15 data-[state=checked]:text-gold-light',
              radio_control: 'size-17',
              radio_indicator: 'size-8',
            }"
            @update:model-value="value => setControl(slot, value)"
          />

          <div class="flex items-center gap-2">
            <div class="flex flex-col">
              <AButton
                icon
                variant="ghost"
                class="px-4 py-0"
                :disabled="props.randomPlaces || index === 0"
                :aria-label="`Поднять место ${index + 1} выше`"
                @click="emit('move', index, -1)"
              >
                <Icon name="lucide:arrow-up" class="size-14" aria-hidden="true" />
              </AButton>

              <AButton
                icon
                variant="ghost"
                class="px-4 py-0"
                :disabled="props.randomPlaces || index === props.slots.length - 1"
                :aria-label="`Опустить место ${index + 1} ниже`"
                @click="emit('move', index, 1)"
              >
                <Icon name="lucide:arrow-down" class="size-14" aria-hidden="true" />
              </AButton>
            </div>

            <AButton
              v-bind="props.handleProps(index)"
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
              :aria-label="`Убрать место ${index + 1}`"
              @click="emit('remove', index)"
            >
              <Icon name="lucide:trash-2" class="size-14" aria-hidden="true" />
            </AButton>
          </div>
        </div>
      </div>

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
import { HEX_PLATE_GRADIENT } from '#shared/constants/tuning.js';
import AButton from '~/components/atoms/AButton.vue';
import AHelp from '~/components/atoms/AHelp.vue';
import AHexagon from '~/components/atoms/AHexagon.vue';
import APicture from '~/components/atoms/APicture.vue';
import ARadioGroup from '~/components/atoms/ARadioGroup.vue';
import ASelect from '~/components/atoms/ASelect.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useHeroPacks } from '~/composables/api/heroes.js';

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

const { heroPack, load: loadHeroPacks } = useHeroPacks();

const currentHero = id => props.heroes.find(hero => hero.id === id) ?? null;
const heroArt = id => heroPack(id)?.hexPortrait || heroPack(id)?.portrait || '';
const heroInitial = id => String(currentHero(id)?.name ?? '').trim().slice(0, 1).toUpperCase();
const healthOf = id => currentHero(id)?.health ?? null;

const usedElsewhere = index =>
  props.slots.filter((_, i) => i !== index).map(slot => slot.heroId);

const heroOptions = index =>
  props.heroes.map(hero => ({
    value: hero.id,
    label: hero.name,
    disabled: usedElsewhere(index).includes(hero.id),
  }));

const setControl = (slot, value) => {
  slot.control = String(value);
};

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

const teamOf = index => (index < 2 ? 1 : 2);

const teamColorOf = index => {
  const team = teamOf(index);
  const first = props.slots[(team - 1) * 2];
  return (
    currentHero(first?.heroId)?.color ||
    (team === 1 ? 'var(--color-info)' : 'var(--color-pink)')
  );
};

const rowClass = index => {
  if (props.draggingIndex === index) return 'participant-card--drag';
  if (props.overIndex === index) return 'participant-card--over';
  return '';
};

const rowStyle = index => {
  if (!props.teams) return undefined;
  if (props.draggingIndex === index || props.overIndex === index) return undefined;
  return { '--participant-border': teamColorOf(index) };
};

onMounted(() => {
  loadHeroPacks().catch(() => {});
});
</script>
