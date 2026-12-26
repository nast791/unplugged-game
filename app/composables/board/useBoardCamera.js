import { computed, reactive, ref } from 'vue';
import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { BOARD } from '~/constants/board.js';

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export const useBoardCamera = ({ bounds, size }) => {
  const target = reactive({ x: 0, z: 0 });
  const zoom = ref(1);
  const elevation = ref((BOARD.camera.elevation * Math.PI) / 180);
  const aspect = computed(
    () => Math.max(Number(size.value.width) || 1, 1) / Math.max(Number(size.value.height) || 1, 1),
  );
  const field = computed(() => ({
    width: Math.max((Number(bounds.value?.maxX) || 0) - (Number(bounds.value?.minX) || 0), 1),
    height: Math.max((Number(bounds.value?.maxY) || 0) - (Number(bounds.value?.minY) || 0), 1),
  }));
  const fov = (BOARD.camera.fov * Math.PI) / 180;
  const baseElevation = (BOARD.camera.elevation * Math.PI) / 180;

  const fitDistance = computed(() => {
    const vHalf = fov / 2;
    const hHalf = Math.atan(Math.tan(vHalf) * aspect.value);
    const width = field.value.width * BOARD.camera.padding;
    const height =
      (field.value.height * Math.sin(baseElevation) + field.value.width * 0.08) *
      BOARD.camera.padding;
    return Math.max(width / (2 * Math.tan(hHalf)), height / (2 * Math.tan(vHalf)));
  });

  const distance = computed(() => fitDistance.value * zoom.value);
  const position = computed(() => [
    target.x,
    Math.sin(elevation.value) * distance.value,
    target.z + Math.cos(elevation.value) * distance.value,
  ]);
  // Читаем elevation, иначе взгляд не пересчитается при наклоне.
  const lookAt = computed(() => {
    elevation.value;
    return [target.x, 0, target.z];
  });

  const clampTarget = () => {
    target.x = clamp(target.x, -field.value.width / 2, field.value.width / 2);
    target.z = clamp(target.z, -field.value.height / 2, field.value.height / 2);
  };

  const panBy = (dx, dy) => {
    const unitsPerPixel =
      (2 * distance.value * Math.tan(fov / 2)) / Math.max(Number(size.value.height) || 1, 1);
    const ahead = (-dy * unitsPerPixel) / Math.max(Math.abs(Math.sin(elevation.value)), 0.2);
    target.x -= dx * unitsPerPixel;
    target.z += ahead;
    clampTarget();
  };

  const tiltBy = dy => {
    const min = (BOARD.camera.tiltMin * Math.PI) / 180;
    const max = (BOARD.camera.tiltMax * Math.PI) / 180;
    elevation.value = clamp(elevation.value - dy * BOARD.camera.tiltSpeed, min, max);
  };

  const zoomBy = factor => {
    zoom.value = clamp(
      zoom.value * factor,
      BOARD.controls.zoom.min,
      BOARD.controls.zoom.max,
    );
  };

  // Отдельная камера для raycast и проекции подсказок.
  const pickCamera = new PerspectiveCamera(
    BOARD.camera.fov,
    1,
    BOARD.camera.near,
    BOARD.camera.far,
  );
  const raycaster = new Raycaster();
  const groundPlane = new Plane(new Vector3(0, 1, 0), 0);
  const point = new Vector3();

  const syncCamera = () => {
    pickCamera.fov = BOARD.camera.fov;
    pickCamera.aspect = aspect.value;
    pickCamera.near = BOARD.camera.near;
    pickCamera.far = BOARD.camera.far;
    pickCamera.position.set(...position.value);
    pickCamera.lookAt(...lookAt.value);
    pickCamera.updateProjectionMatrix();
    pickCamera.updateMatrixWorld();
  };

  const groundPoint = ({ x, y }) => {
    syncCamera();
    const width = Math.max(Number(size.value.width) || 1, 1);
    const height = Math.max(Number(size.value.height) || 1, 1);
    raycaster.setFromCamera(new Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1), pickCamera);
    const hit = raycaster.ray.intersectPlane(groundPlane, point);
    return hit ? [hit.x, 0, hit.z] : null;
  };

  return {
    position,
    lookAt,
    aspect,
    panBy,
    tiltBy,
    zoomBy,
    groundPoint,
  };
};
