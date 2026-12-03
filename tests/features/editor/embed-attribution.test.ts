// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import EmbedAttributionFooter from '@/features/editor/components/sidebar/EmbedAttributionFooter.vue'

vi.mock('@/features/editor/components/library/BlockLibrary.vue', () => ({
  default: {
    name: 'BlockLibrary',
    template: '<div data-slot="block-library-stub" />',
  },
}))

vi.mock('@/features/editor/components/tree/Tree.vue', () => ({
  default: {
    name: 'Tree',
    template: '<div data-slot="tree-stub" />',
  },
}))

vi.mock('@/features/editor/components/sidebar/SidebarFooter.vue', () => ({
  default: {
    name: 'SidebarFooter',
    template: '<div data-slot="sidebar-footer-stub" />',
  },
}))

describe('embed attribution footer', () => {
  let activeApp: ReturnType<typeof createApp> | null = null
  let activeHost: HTMLElement | null = null

  afterEach(() => {
    activeApp?.unmount()
    activeHost?.remove()
    activeApp = null
    activeHost = null
    document.body.innerHTML = ''
    window.history.replaceState({}, '', '/')
  })

  function mountComponent(component: unknown) {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const app = createApp(component as Parameters<typeof createApp>[0])
    app.mount(host)
    activeApp = app
    activeHost = host
    return host
  }

  it('renders attribution link and opens AGPL-3.0 legal notice dialog', async () => {
    const host = mountComponent(EmbedAttributionFooter)
    const footer = host.querySelector('[data-slot="embed-attribution-footer"]')
    expect(footer).not.toBeNull()

    const brandLink = footer?.querySelector('a')
    expect(brandLink?.getAttribute('aria-label')).toBe('Colspan')
    expect(brandLink?.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(brandLink?.getAttribute('href')).toBe('https://colspan.dev')
    expect(brandLink?.getAttribute('target')).toBe('_blank')
    expect(brandLink?.getAttribute('rel')).toBe('noopener noreferrer')

    const trigger = footer?.querySelector('button')
    expect(trigger?.textContent?.trim()).toBe('License & source')

    trigger?.click()
    await nextTick()
    await nextTick()

    const bodyText = document.body.textContent ?? ''
    expect(bodyText).toContain('Anton Reshetov')
    expect(bodyText).toContain('AGPL-3.0')
    expect(bodyText).toContain('without warranty')

    const dialogHrefs = [...document.body.querySelectorAll('[role="dialog"] a')].map(link =>
      link.getAttribute('href'),
    )
    expect(dialogHrefs).toEqual([
      'https://github.com/colspan-dev/colspan',
      'https://github.com/colspan-dev/colspan/blob/main/LICENSE',
      'https://colspan.dev/#licence',
    ])
  })

  it('shows compact attribution instead of support footer in ?embed=1 sidebar', async () => {
    window.history.replaceState({}, '', '/?embed=1')
    const { default: TheSidebar }
      = await import('@/features/editor/components/sidebar/TheSidebar.vue')
    const host = mountComponent(TheSidebar)

    expect(host.querySelector('[data-slot="embed-attribution-footer"]')).not.toBeNull()
    expect(host.querySelector('[data-slot="sidebar-footer-stub"]')).toBeNull()
    expect(host.querySelector('[data-slot="sidebar-support-card"]')).toBeNull()
  })

  it('keeps the standalone sidebar footer outside ?embed=1', async () => {
    window.history.replaceState({}, '', '/')
    const { default: TheSidebar }
      = await import('@/features/editor/components/sidebar/TheSidebar.vue')
    const host = mountComponent(TheSidebar)

    expect(host.querySelector('[data-slot="embed-attribution-footer"]')).toBeNull()
    expect(host.querySelector('[data-slot="sidebar-footer-stub"]')).not.toBeNull()
  })
})
