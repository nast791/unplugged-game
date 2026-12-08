<template>
  <section class="flex flex-col gap-12" aria-label="Предметы героя">
    <article v-for="item in props.items" :key="item.id" :class="skin.item_frame">
      <div :class="[skin.item_body, 'p-14']">
        <div class="flex flex-wrap items-center gap-10">
          <span
            class="flex size-32 shrink-0 items-center justify-center"
            :style="{
              '--item-color': itemView(item).color || item.color || 'var(--color-gold-soft)',
            }"
          >
            <APicture
              v-if="itemView(item).kind === 'image' && itemView(item).src"
              :src="itemView(item).src"
              provider="none"
              preset="heroArt"
              alt=""
              class="size-32 object-contain"
              :class="itemView(item).muted && 'opacity-40 grayscale'"
              aria-hidden="true"
            />

            <Icon
              v-else
              :name="itemView(item).src || 'lucide:shield'"
              class="size-32!"
              :class="itemView(item).muted ? 'text-dim' : 'text-[var(--item-color)]'"
              aria-hidden="true"
            />
          </span>

          <span class="text-18 text-ink font-medium">{{ item.name || item.id }}</span>

          <span v-if="item.display === 'counter'" class="text-14 text-dim shrink-0 lining-nums">
            × {{ item.count }}
          </span>

          <span
            v-if="statusesOf(item).length"
            class="border-line/60 bg-surface-3/80 text-ink text-13 rounded-4 ml-auto shrink-0 border-2 px-10 py-4 whitespace-nowrap"
          >
            {{ statusesOf(item).join(' / ') }}
          </span>
        </div>

        <p v-if="item.description" class="text-14 text-dim mt-10 leading-[1.35]">
          {{ item.description }}
        </p>
      </div>
    </article>
  </section>
</template>

<script setup>
// Блок предметов из карточки героя
import APicture from '~/components/atoms/APicture.vue';
import { itemStateView } from '~/composables/game/useGameHelpers.js';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  items: { type: Array, default: () => [] },
});

const { styles: skin } = useUI('heroItem');

const itemView = item => itemStateView(item);
const statusesOf = item =>
  (item?.states ?? []).map(state => String(state?.label ?? '').trim()).filter(Boolean);
</script>
