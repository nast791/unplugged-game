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
              :class="row.type === 'hero' ? 'font-medium' : 'font-normal'"
            >
              {{ row.name }}<span v-if="row.count > 1" class="text-dim"> ×{{ row.count }}</span>
            </th>
            <td class="text-16 px-4 py-12 text-center lining-nums">{{ row.hp }}</td>
            <td class="text-16 px-4 py-12 text-center lining-nums">{{ row.attack }}</td>
            <td class="text-16 px-4 py-12 text-center lining-nums">{{ row.move }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup>
// Карточка героя - Таблица характеристик
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  fighters: { type: Array, default: () => [] },
});

const { styles: panel } = useUI('heroPanel');

const rowOf = fighter => ({
  key: `${fighter.type}-${fighter.id}`,
  name: fighter.name ?? fighter.id,
  hp: Number(fighter.hp) || 0,
  attack: Number(fighter.attackRange) || 1,
  move: Number(fighter.move) || 0,
  count: Number(fighter.count) || 1,
  type: fighter.type,
});

const rows = computed(() => {
  const list = props.fighters ?? [];
  const heroes = list.filter(fighter => fighter.type === 'hero').map(rowOf);
  // одинаковые помощники — одной строкой с количеством, разные — своими строками
  const assistants = new Map();

  for (const fighter of list.filter(fighter => fighter.type === 'assistant')) {
    const row = assistants.get(fighter.id);
    if (row) {
      row.count += Number(fighter.count) || 1;
      continue;
    }
    assistants.set(fighter.id, rowOf(fighter));
  }

  return [...heroes, ...assistants.values()];
});
</script>
