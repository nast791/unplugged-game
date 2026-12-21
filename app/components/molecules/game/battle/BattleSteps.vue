<template>
  <AScroll class="min-h-0 flex-1 px-12" type="auto" :ui="SCROLL_UI">
    <ol v-if="props.steps.length && props.revealed" class="flex flex-col gap-4 py-8">
      <li
        v-for="(step, index) in props.steps"
        :key="step.key"
        data-battle-step
        class="rounded-4 flex items-start gap-8 px-6 py-2"
      >
        <Icon
          :name="shown(index) ? step.statusIcon : 'lucide:hourglass'"
          :class="[shown(index) ? step.statusTone : 'text-dim', 'mt-2 size-16 shrink-0']"
          aria-hidden="true"
        />

        <div class="flex min-w-0 flex-1 flex-col gap-2">
          <span class="text-15 text-cream truncate font-light">
            <template v-for="(part, partIndex) in lineParts(step.line)" :key="partIndex">
              <span v-if="partIndex" class="font-semibold"> · </span>{{ part }}
            </template>
          </span>
          <span v-if="step.property" data-battle-step-property class="text-15 text-white">
            {{ step.property }}
          </span>
          <span
            v-if="shown(index) && step.resultParts.length"
            data-battle-step-result
            class="text-15"
          >
            <span class="text-cream">Результат: </span>
            <template v-for="(part, partIndex) in step.resultParts" :key="partIndex">
              <template v-if="part.card">
                <span>{{ part.before }}</span>
                <ATooltip :text="part.card.text">
                  <span
                    data-battle-step-card
                    class="underline decoration-dotted underline-offset-2"
                  >
                    {{ part.card.name }}
                  </span>

                  <template #content>
                    <div
                      class="flex max-h-[60dvh] w-260 flex-col gap-6 overflow-y-auto"
                      data-battle-step-card-text
                    >
                      <CardText :text="part.card.text" tone="page-bright" />

                      <CardOptions
                        v-if="part.card.options?.length"
                        :options="part.card.options"
                        tone="page-bright"
                      />
                    </div>
                  </template>
                </ATooltip>
                <span>{{ part.after }}</span>
              </template>
              <span v-else>{{ part.text }}</span>
            </template>
          </span>
        </div>

        <span
          v-if="shown(index)"
          data-battle-step-status
          class="text-15 shrink-0"
          :class="step.statusTone"
        >
          {{ step.statusLabel }}
        </span>
      </li>
    </ol>
  </AScroll>
</template>

<script setup>
// Лента свойств битвы
import AScroll from '~/components/atoms/AScroll.vue';
import ATooltip from '~/components/atoms/ATooltip.vue';
import CardOptions from '~/components/molecules/game/cards/CardOptions.vue';
import CardText from '~/components/molecules/game/cards/CardText.vue';

const SCROLL_UI = {
  scrollbar_y: 'flex w-2 justify-center rounded-8 bg-white/10 transition-colors',
  thumb_y: 'relative w-full! rounded-8 bg-gold-light transition-colors hover:bg-gold-pale',
};

const props = defineProps({
  steps: { type: Array, default: () => [] },
  // сколько шагов уже показано: остальные ждут своей очереди с песочными часами
  shownSteps: { type: Number, default: 0 },
  revealed: { type: Boolean, default: false },
});

// Точки-разделители строки шага рисуются отдельными span'ами: в тонком начертании они терялись,
// у них своё начертание пожирнее (`·`)
const lineParts = line => String(line ?? '').split(' · ');

const shown = index => index < props.shownSteps;
</script>
