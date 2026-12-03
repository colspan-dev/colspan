<script setup lang="ts">
import { TheEditor, TheHeader } from '@/features/editor'
import { getEmbedConfig } from '@/features/editor/model'
import { useTelemetry } from '@/services/telemetry'

const { enabled: isEmbed } = getEmbedConfig()

if (!isEmbed)
  useTelemetry()
</script>

<template>
  <div
    id="app"
    class="grid h-screen"
    :class="
      isEmbed
        ? 'grid-rows-1 [--header-height:0px] [--sidebar-footer-height:36px]'
        : '[grid-template-rows:var(--header-height)_1fr]'
    "
  >
    <TheHeader v-if="!isEmbed" />
    <TheEditor />
  </div>
</template>
