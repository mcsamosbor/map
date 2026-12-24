<script setup lang="ts">
import { repoManager } from "@/main";
import { useMapStore } from "@/stores/map";
import { MapIds, MapNames, type MapId } from "@/types/map";

const mapStore = useMapStore();

const selectMap = (mapId: MapId) => {
  void repoManager.changeMap(mapId);
};
</script>

<template>
  <div class="map-switcher" role="tablist" aria-label="Карта">
    <button
      v-for="mapId in MapIds"
      :key="mapId"
      class="map-switcher-button"
      :class="{ enabled: mapStore.mapId === mapId }"
      role="tab"
      :aria-selected="mapStore.mapId === mapId"
      :disabled="mapStore.switching"
      @click="selectMap(mapId)"
    >
      {{ MapNames[mapId] }}
    </button>
  </div>
</template>

<style lang="scss" scoped>
.map-switcher {
  display: flex;
  flex-direction: row;
  gap: 4px;
  padding: 3px;
  border-radius: 10px;
  background-color: var(--bg-button-color);
}

.map-switcher-button {
  all: unset;
  box-sizing: border-box;
  flex: 1;
  text-align: center;
  padding: 6px 10px;
  border-radius: 8px;
  cursor: pointer;

  font-family: Roboto;
  font-weight: 600;
  font-size: 15px;
  color: var(--str-button-font);

  &:hover:not(:disabled) {
    color: var(--str-value-font);
  }

  &.enabled {
    background-color: var(--bg-button-color-enabled);
    color: var(--str-button-font-active);
  }

  &:disabled {
    cursor: progress;
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }
}
</style>
