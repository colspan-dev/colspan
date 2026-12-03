<script setup lang="ts">
// See NOTICE at the repository root for the additional attribution term for this component.
import { version } from '#/package.json'
import { ref } from 'vue'
import { Button } from '@/shared/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog'

const licenseDialogOpen = ref(false)
const year = new Date().getFullYear()
</script>

<template>
  <div
    data-slot="embed-attribution-footer"
    class="flex h-full items-center gap-1.5 px-3 text-xs text-muted-foreground"
  >
    <a
      href="https://colspan.dev"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Colspan"
      class="inline-flex shrink-0 items-center text-foreground/80 transition-colors hover:text-foreground"
    >
      <SvgLogoWhite
        aria-hidden="true"
        class="h-3.5 w-auto [&_path]:fill-current"
      />
    </a>
    <span aria-hidden="true">·</span>
    <button
      type="button"
      class="cursor-pointer text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
      @click="licenseDialogOpen = true"
    >
      License &amp; source
    </button>
  </div>

  <Dialog v-model:open="licenseDialogOpen">
    <DialogContent class="sm:max-w-[440px]">
      <DialogHeader>
        <DialogTitle>Colspan v{{ version }}</DialogTitle>
        <DialogDescription> Open-source drag-and-drop HTML email builder. </DialogDescription>
      </DialogHeader>

      <div class="space-y-3 text-sm leading-5 text-muted-foreground">
        <p class="font-medium text-foreground">
          Copyright © 2022–{{ year }} Anton Reshetov.
        </p>
        <p>
          This software is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0) and
          is provided "as is", without warranty of any kind. You may copy, modify, and redistribute
          it under the terms of AGPL-3.0.
        </p>
        <p>
          Commercial licensing for proprietary embedding and white-label use without AGPL-3.0
          obligations is available separately.
        </p>
      </div>

      <div class="grid gap-2">
        <Button
          as="a"
          variant="outline"
          href="https://github.com/colspan-dev/colspan"
          target="_blank"
          rel="noopener noreferrer"
        >
          View source on GitHub
        </Button>
        <Button
          as="a"
          variant="outline"
          href="https://github.com/colspan-dev/colspan/blob/main/LICENSE"
          target="_blank"
          rel="noopener noreferrer"
        >
          Read AGPL-3.0 license
        </Button>
        <Button
          as="a"
          variant="ghost"
          href="https://colspan.dev/#licence"
          target="_blank"
          rel="noopener noreferrer"
        >
          Commercial license &amp; website
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
