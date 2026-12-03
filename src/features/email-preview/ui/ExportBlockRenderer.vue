<script setup lang="ts">
import type { CSSProperties } from 'vue'
import type { BlockNode } from '@/entities/block'
import { MColumn, MRow } from '@mysigmail/vue-email-components'
import { computed } from 'vue'
import {
  hasPositiveBorderRadius,
  parseEmailColor,
  resolveBorderRadiusStyle,
  resolveOpacityStyle,
  resolveOpaqueEmailColor,
} from '@/entities/style'
import { resolveBorderStyle } from '@/features/email-preview/lib/resolve-border-style'
import ExportBlockRendererRowNode from '@/features/email-preview/ui/ExportBlockRendererRowNode.vue'

interface Props {
  block: BlockNode
}

const props = defineProps<Props>()

const blockColor = computed(() => parseEmailColor(props.block.settings.backgroundColor))
const blockBgcolor = computed(() =>
  blockColor.value && blockColor.value.alpha > 0
    ? resolveOpaqueEmailColor(props.block.settings.backgroundColor)
    : undefined,
)

const blockStyle = computed<CSSProperties>(() => {
  const s = props.block.settings
  const style: CSSProperties = {}

  if (s.backgroundColor)
    style.backgroundColor = blockColor.value?.alpha === 0 ? 'transparent' : s.backgroundColor

  if (s.spacing?.padding) {
    const [t, r, b, l] = s.spacing.padding
    style.padding = `${t}px ${r}px ${b}px ${l}px`
  }

  if (s.backgroundImage?.url) {
    style.backgroundImage = `url(${s.backgroundImage.url})`
    style.backgroundRepeat = s.backgroundImage.repeat
    style.backgroundSize = s.backgroundImage.size
    style.backgroundPosition = s.backgroundImage.position
  }

  return style
})
</script>

<template>
  <div :style="{ opacity: resolveOpacityStyle(block.settings.opacity) }">
    <MRow
      :style="{
        maxWidth: '100%',
        borderRadius: resolveBorderRadiusStyle(block.settings.borderRadius),
        overflow: hasPositiveBorderRadius(block.settings.borderRadius) ? 'hidden' : undefined,
        ...resolveBorderStyle(block.settings.border),
      }"
    >
      <MColumn
        :bgcolor="blockBgcolor"
        :style="blockStyle"
      >
        <ExportBlockRendererRowNode
          v-for="row in block.rows"
          :key="row.id"
          :row="row"
        />
      </MColumn>
    </MRow>
  </div>
</template>
