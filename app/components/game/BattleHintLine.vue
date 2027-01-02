<template>
  <div data-hint-line class="flex items-start gap-8">
    <Icon
      v-if="!line.noIcon"
      :name="line.icon || 'lucide:circle-help'"
      :class="[line.tone || 'text-dim', line.iconClass || 'mt-1', 'size-16 shrink-0']"
      aria-hidden="true"
    />
    <span v-else class="size-16 shrink-0" aria-hidden="true" />

    <div class="flex min-w-0 flex-1 flex-col gap-2">
      <span
        :class="[
          'text-15 min-w-0 leading-[1.2]',
          line.textTone || 'text-ink',
        ]"
      >
        {{ line.text }}
      </span>

      <div
        v-if="line.resultParts?.length"
        data-battle-hint-result
        class="text-15 text-cream leading-[1.2]"
      >
        <span class="text-gold-light">Результат: </span>
        <template v-for="(part, partIndex) in line.resultParts" :key="partIndex">
          <template v-if="part.card">
            <span>{{ part.before }}</span>
            <ATooltip
              :text="part.card.text"
              :ui="{ tooltip_content: 'z-[90]' }"
            >
              <span
                data-battle-step-card
                class="cursor-help underline decoration-dotted underline-offset-2"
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
          <span v-else :class="part.tone">{{ part.text }}</span>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
// Строка окна подсказок битвы: свойство, результат и карта с подсказкой по наведению
import ATooltip from '~/components/atoms/ATooltip.vue';
import CardOptions from '~/components/cards/CardOptions.vue';
import CardText from '~/components/cards/CardText.vue';

defineProps({
  line: { type: Object, required: true },
});
</script>
