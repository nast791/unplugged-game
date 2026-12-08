<template>
  <div
    v-if="toast"
    class="rounded-4 border-line bg-surface text-16 pointer-events-none absolute bottom-96 left-1/2 z-50 -translate-x-1/2 border-2 px-20 py-10"
    role="status"
    aria-live="polite"
  >
    {{ toast }}
  </div>
</template>

<script setup>
// Тост лобби
import { useToast } from '~/composables/ui/useToast.js';

const { toast } = useToast();
</script>
