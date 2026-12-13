<template>
  <section :class="[panel.panel_frame, 'min-w-0']" aria-label="Характеристики героя">
    <div :class="[panel.panel_body, 'px-12 py-6']">
      <table class="w-full table-fixed border-collapse">
        <colgroup>
          <col class="w-2/5" />
          <col class="w-1/5" />
          <col class="w-1/5" />
          <col class="w-1/5" />
        </colgroup>

        <thead>
          <tr class="border-line/60 border-b-2">
            <th scope="col" class="py-10 pr-8 text-left" aria-label="Бойцы"></th>
            <th scope="col" class="text-dim text-14 px-4 py-10 text-center font-medium">Здоровье</th>
            <th scope="col" class="text-dim text-14 px-4 py-10 text-center font-medium">Удар</th>
            <th scope="col" class="text-dim text-14 px-4 py-10 text-center font-medium">Шаг</th>
          </tr>
        </thead>

        <tbody>
          <tr v-for="row in rows" :key="row.key" class="border-line/40 border-b-2 last:border-b-0">
            <th
              scope="row"
              class="text-16 py-12 pr-8 text-left break-words"
              :class="[row.type === 'hero' ? 'font-medium' : 'font-normal', nameTone(row)]"
            >
              {{ row.name }}<span v-if="row.count > 1" class="text-dim"> ×{{ row.count }}</span>
            </th>

            <td class="text-16 px-4 py-12 text-center lining-nums">
              <template v-if="props.live">
                <span :class="hpTone(row)">{{ row.hp.current }}</span>
                <span class="text-dim"> / {{ row.hp.total }}</span>
              </template>
              <template v-else>{{ row.hp.total }}</template>
            </td>

            <td class="text-16 px-4 py-12 text-center lining-nums">
              <template v-if="props.live">
                <span :class="row.attack.current === row.attack.base ? 'text-ink' : 'text-info'">
                  {{ row.attack.current }}
                </span>
                <span class="text-dim"> / {{ row.attack.base }}</span>
              </template>
              <template v-else>{{ row.attack.base }}</template>
            </td>

            <td class="text-16 px-4 py-12 text-center lining-nums">
              <template v-if="props.live">
                <span :class="row.move.current === row.move.base ? 'text-ink' : 'text-info'">
                  {{ row.move.current }}
                </span>
                <span class="text-dim"> / {{ row.move.base }}</span>
              </template>
              <template v-else>{{ row.move.base }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup>
// Карточка героя - Таблица характеристик
import { HEALTH_THRESHOLDS } from '~/constants/health.js';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  /** Строки модели (см. `useHeroCardModel`): боец на строку, со своими числами. */
  fighters: { type: Array, default: () => [] },
  /**
   * `true` — карточка в партии: каждая копия помощника своей строкой, здоровье «текущее / общее»,
   * удар и шаг показывают отклонение от паспортного. `false` — витрина страницы героев.
   */
  live: { type: Boolean, default: false },
});

const { styles: panel } = useUI('heroPanel');

const rows = computed(() => {
  if (props.live) return props.fighters;

  const list = [];
  for (const fighter of props.fighters ?? []) {
    if (fighter.type !== 'assistant') {
      list.push({ ...fighter, count: 1 });
      continue;
    }

    // одинаковые помощники на витрине — одной строкой с количеством
    const same = list.find(entry => entry.type === 'assistant' && entry.group === fighter.group);
    if (same) {
      same.count += 1;
      continue;
    }
    list.push({ ...fighter, count: 1 });
  }
  return list;
});

const nameTone = row => (row.dead ? 'text-dim' : 'text-ink');

const hpTone = row => {
  const total = Number(row.hp.total) || 1;
  const percent = (Number(row.hp.current) / total) * 100;
  if (percent <= HEALTH_THRESHOLDS.low) return 'text-danger';
  if (percent <= HEALTH_THRESHOLDS.mid) return 'text-gold';
  return 'text-success';
};
</script>
