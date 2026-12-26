import { computed } from 'vue';
import { useStatuses } from '~/composables/api/statuses.js';
import { BOARD } from '~/constants/board.js';

export const useBoardStatuses = ({ board, tokens, thickness }) => {
  const { statusOf } = useStatuses();

  const statusItems = computed(() => {
    const height = thickness.value * BOARD.marker.height;
    return tokens.value.flatMap(piece =>
      board
        .fighterStatusBadges(piece.token)
        .map(badge => {
          const art = statusOf(badge.id)?.art;
          if (!art) return null;
          return {
            key: `${piece.key}-${badge.id}`,
            badge,
            art,
            position: [
              piece.position[0] + (badge.anchor.x - piece.token.x),
              height / 2,
              piece.position[2] + (badge.anchor.y - piece.token.y),
            ],
            radius: badge.anchor.outer,
            height,
          };
        })
        .filter(Boolean),
    );
  });

  return { statusItems };
};
