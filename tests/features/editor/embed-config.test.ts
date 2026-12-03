import { describe, expect, it } from 'vitest'
import { parseEmbedConfig } from '@/features/editor/model/embed-config'

describe('embed configuration', () => {
  it.each(['', '?embed=0', '?embed=true', '?targetOrigin=https://host.example'])(
    'keeps the editor standalone for %s',
    (search) => {
      expect(parseEmbedConfig(search)).toEqual({
        enabled: false,
        bridgeEnabled: false,
        targetOrigin: null,
      })
    },
  )

  it('allows the protocol without an explicit target origin', () => {
    expect(parseEmbedConfig('?embed=1')).toEqual({
      enabled: true,
      bridgeEnabled: true,
      targetOrigin: null,
    })
  })

  it.each([
    ['http://localhost:4174', 'http://localhost:4174'],
    ['https://MAIL.example:443', 'https://mail.example'],
    ['https://[::1]:8443', 'https://[::1]:8443'],
  ])('normalizes %s to its origin', (value, origin) => {
    expect(parseEmbedConfig(`?embed=1&targetOrigin=${encodeURIComponent(value)}`)).toEqual({
      enabled: true,
      bridgeEnabled: true,
      targetOrigin: origin,
    })
  })

  it.each([
    '',
    'null',
    'not an origin',
    'javascript:alert(1)',
    'file://local',
    'ftp://host.example',
    'https://host.example/path',
    'https://host.example?',
    'https://host.example#',
    'https://user@host.example',
    'http://host.example:broken',
    'http://host.\texample',
  ])('disables the bridge for an explicitly invalid origin %j', (value) => {
    expect(parseEmbedConfig(`?embed=1&targetOrigin=${encodeURIComponent(value)}`)).toEqual({
      enabled: true,
      bridgeEnabled: false,
      targetOrigin: null,
    })
  })

  it('rejects duplicate target origins', () => {
    expect(
      parseEmbedConfig('?embed=1&targetOrigin=https://a.example&targetOrigin=https://b.example')
        .bridgeEnabled,
    ).toBe(false)
  })
})
