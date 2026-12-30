<template>
  <aside :class="[panel.panel_frame, 'sticky top-24 z-10 w-280 shrink-0 self-start']" data-deck-filters>
    <div
      :class="[
        panel.panel_body,
        'flex max-h-[calc(100dvh-260*var(--spacing))] flex-col overflow-hidden',
      ]"
    >
      <AScroll class="min-h-0 flex-1">
        <div class="flex flex-col gap-16 p-12">
          <div class="flex flex-col gap-6">
            <div
              v-for="row in statsRows"
              :key="row.label"
              class="flex items-baseline justify-between gap-12"
            >
              <span class="text-14 text-dim">{{ row.label }}</span>
              <span class="text-14 text-gold-light lining-nums">{{ row.value }}</span>
            </div>
          </div>

          <div class="bg-line/70 h-1 w-full shrink-0" data-deck-divider aria-hidden="true" />

          <div v-for="group in props.groups" :key="group.key" class="flex flex-col gap-6">
            <div class="flex items-center justify-between gap-8">
              <h3 class="text-13 text-dim font-semibold tracking-[0.06em] uppercase">
                {{ group.title }}
              </h3>

              <button
                v-if="group.key === 'type' && hasActive"
                type="button"
                class="text-13 text-dim hover:text-ink transition-colors"
                data-deck-reset
                @click="emit('reset')"
              >
                Сбросить
              </button>
            </div>

            <ACheckbox
              v-for="item in group.items"
              :key="item.id"
              :model-value="checked(group.key, item.id)"
              preset="checkboxDeck"
              @update:model-value="emit('toggle', group.key, item.id)"
            >
              <span class="flex w-full min-w-0 items-center gap-8">
                <span
                  v-if="item.dot"
                  class="size-10 shrink-0 rounded-full"
                  :class="item.dot"
                  aria-hidden="true"
                />
                <span class="text-14 min-w-0 flex-1 truncate">{{ item.label }}</span>
                <span class="text-14 lining-nums">{{ item.count }}</span>
              </span>
            </ACheckbox>
          </div>
        </div>
      </AScroll>
    </div>
  </aside>
</template>

<script setup>
// Панель фильтров колоды: статистика, группы фильтров на атоме ACheckbox
import ACheckbox from '~/components/atoms/ACheckbox.vue';
import AScroll from '~/components/atoms/AScroll.vue';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  /** `{ total, unique, attack, defense }` из `deckStats`. */
  stats: { type: Object, required: true },
  /** Группы фильтров: `{ key, title, items: [{ id, label, count, dot? }] }`. */
  groups: { type: Array, default: () => [] },
  /** Выбранные значения по группам: массивы id (чекбоксы), пустой массив — фильтр снят. */
  active: { type: Object, required: true },
});

const emit = defineEmits(['toggle', 'reset']);

const { styles: panel } = useUI('heroPanel');

const format = value => (value == null ? '—' : value.toFixed(1).replace('.', ','));

const statsRows = computed(() => [
  { label: 'Всего карт', value: props.stats.total },
  { label: 'Всего уникальных карт', value: props.stats.unique },
  { label: 'Средняя атака', value: format(props.stats.attack) },
  { label: 'Средняя защита', value: format(props.stats.defense) },
]);

const hasActive = computed(() =>
  Object.values(props.active ?? {}).some(value => (value ?? []).length > 0),
);

const checked = (group, id) => (props.active[group] ?? []).includes(id);
</script>
