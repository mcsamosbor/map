<script setup lang="ts">
import SegmentedSwitch from "./SegmentedSwitch.vue";
import { repoManager } from "@/main";
import { useMapStore } from "@/stores/map";
import { MapIds, MapNames, type MapId } from "@/types/map";

const mapStore = useMapStore();

const options = MapIds.map((mapId) => ({ value: mapId, label: MapNames[mapId] }));

const selectMap = (mapId: MapId) => {
  void repoManager.changeMap(mapId);
};
</script>

<template>
  <SegmentedSwitch
    label="Карта"
    :options="options"
    :model-value="mapStore.mapId"
    :disabled="mapStore.switching"
    @update:model-value="selectMap"
  ></SegmentedSwitch>
</template>
