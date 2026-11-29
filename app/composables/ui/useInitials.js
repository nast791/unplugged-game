import { computed } from 'vue';
import { resolveValue } from '~/composables/ui/useReactiveOptions.js';

export const initialsOf = value =>
  String(value ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0]?.toUpperCase() ?? '')
    .join('');

export const useInitials = source => computed(() => initialsOf(resolveValue(source)));

export default useInitials;
