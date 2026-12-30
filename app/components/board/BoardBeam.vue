<template>
  <TresGroup :position="beam.position">
    <TresMesh :position="[0, beam.height / 2, 0]">
      <TresCylinderGeometry
        :args="[beam.radius, beam.radius, beam.height, 32, 1, true]"
      />
      <TresMeshBasicMaterial
        :map="texture"
        :color="beam.tone"
        :transparent="true"
        :opacity="beam.opacity + (beam.pulsing ? pulse * 0.22 : 0)"
        :depth-write="false"
        :tone-mapped="false"
      />
    </TresMesh>
  </TresGroup>
</template>

<script setup>
// Светящийся столб
defineProps({
  beam: { type: Object, required: true },
  texture: { type: Object, default: null },
  pulse: { type: Number, default: 0 },
});
</script>
