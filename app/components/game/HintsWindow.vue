<template>
  <section v-if="hasContent" :class="rootClass" role="status" aria-live="polite" :aria-atomic="false">
    <div :class="styles.hints_glow" aria-hidden="true" />

    <div :class="styles.hints_frame">
      <div :class="styles.hints_body">
        <div class="flex min-w-0 flex-1 flex-col gap-8">
          <div v-if="hasText" class="flex min-w-0 items-start gap-14">
            <Icon :name="icon" :class="[styles.hints_icon, iconToneClass]" aria-hidden="true" />

            <div class="flex min-w-0 flex-col gap-2">
              <div :class="[styles.hints_text, textToneClass]" data-hint-text>
                {{ props.text }}
              </div>
            </div>
          </div>

          <div
            v-if="hasText && linesMode"
            class="hint-divider"
            aria-hidden="true"
          />

          <div
            v-if="scrollLines"
            class="min-h-0"
            :class="scrollHeight ? '' : 'h-[calc(var(--spacing)*204)]'"
            :style="scrollHeight ? { height: `${scrollHeight}px` } : null"
          >
            <AScroll ref="scrollRef" class="h-full" preset="scrollBattleSteps" type="auto">
              <div ref="listRef" class="flex flex-col gap-4" data-battle-hint-list>
                <template v-for="(row, index) in displayRows" :key="rowKey(row, index)">
                  <div
                    v-if="row.divider"
                    class="hint-divider"
                    aria-hidden="true"
                  />
                  <BattleHintLine v-else :line="row.line" />
                </template>
              </div>
            </AScroll>
          </div>

          <div
            v-else-if="linesMode"
            ref="listRef"
            class="flex flex-col gap-4"
            data-battle-hint-list
          >
            <template v-for="(row, index) in displayRows" :key="rowKey(row, index)">
              <div
                v-if="row.divider"
                class="hint-divider mt-5 mb-2"
                aria-hidden="true"
              />
              <BattleHintLine v-else :line="row.line" />
            </template>
          </div>

          <slot />
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
// Панель подсказок и информации
import { onBeforeUnmount, onMounted } from 'vue';
import AScroll from '~/components/atoms/AScroll.vue';
import BattleHintLine from '~/components/game/BattleHintLine.vue';
import { useUI } from '~/composables/ui/useUI';
import { cn } from '~/ui/cn.js';

const props = defineProps({
  text: { type: String, default: '' },
  tone: { type: String, default: 'hint' },
  preset: { type: String, default: 'hintsWindow' },
  ui: { type: Object, default: () => ({}) },
  // строки битвы (свойства, статусы, урон): окно растёт до 8 строк, дальше — скролл как у карт
  lines: { type: Array, default: () => [] },
});

const { styles } = useUI(
  () => props.preset,
  () => props.ui,
);

const ICONS = {
  hint: 'lucide:lightbulb',
  wait: 'lucide:hourglass',
  danger: 'lucide:circle-alert',
  damage: 'lucide:lightbulb',
};

const tone = computed(() => (props.tone in ICONS ? props.tone : 'hint'));
const icon = computed(() => ICONS[tone.value]);
const iconToneClass = computed(() => styles.value[`hints_icon_${tone.value}`]);
const textToneClass = computed(() => styles.value[`hints_text_${tone.value}`]);

const hasText = computed(() => String(props.text ?? '').trim() !== '');
const linesMode = computed(() => props.lines.length > 0);
const scrollLines = computed(() => props.lines.length > 8);
const hasContent = computed(() => linesMode.value || hasText.value);
const displayRows = computed(() => {
  const damageAt = props.lines.findIndex(line => line.damage === true);
  if (damageAt <= 0) return props.lines.map(line => ({ line }));
  return [
    ...props.lines.slice(0, damageAt).map(line => ({ line })),
    { divider: true },
    ...props.lines.slice(damageAt).map(line => ({ line })),
  ];
});
const rowKey = (row, index) => (row.divider ? 'damage-divider' : `${index}-${row.line.text}`);

const listRef = ref(null);
const scrollRef = ref(null);
const scrollHeight = ref(0);

const linesSignature = computed(() =>
  props.lines
    .map(line => {
      const result = (line.resultParts ?? [])
        .map(part =>
          part.card
            ? `${part.before ?? ''}${part.card.name}${part.after ?? ''}`
            : (part.text ?? ''),
        )
        .join('');
      return `${line.text}\u0001${result}`;
    })
    .join('\u0002'),
);

const measureScrollHeight = async () => {
  await nextTick();
  if (!scrollLines.value || !listRef.value) {
    scrollHeight.value = 0;
    return;
  }
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return;

  const rows = [...listRef.value.querySelectorAll('[data-hint-line]')].slice(0, 8);
  if (rows.length < 8) {
    scrollHeight.value = 0;
    return;
  }
  const stylesOfList = getComputedStyle(listRef.value);
  const gap = Number.parseFloat(stylesOfList.rowGap) || 0;
  const height =
    rows.reduce((total, row) => total + row.getBoundingClientRect().height, 0) +
    gap * (rows.length - 1);
  scrollHeight.value = Math.ceil(height);
};

// Список битвы растёт вниз: каждая новая строка прокручивает окно к последней.
watch(
  () => [props.lines.length, props.lines.at(-1)?.text],
  async () => {
    if (!linesMode.value || !scrollLines.value) return;
    await nextTick();
    const exposed = scrollRef.value?.viewportElement ?? null;
    const viewport = exposed?.value ?? exposed;
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  },
);

watch([() => props.lines.length, scrollLines, linesSignature], measureScrollHeight, {
  flush: 'post',
});

const onResize = () => {
  void measureScrollHeight();
};

onMounted(() => {
  void measureScrollHeight();
  if (typeof window !== 'undefined') window.addEventListener('resize', onResize);
});

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') window.removeEventListener('resize', onResize);
});

const rootClass = computed(() =>
  cn(styles.value.hints_root, 'pointer-events-auto absolute top-12 left-1/2 -translate-x-1/2'),
);
</script>
