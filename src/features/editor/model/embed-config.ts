export function parseHttpOrigin(value: string) {
  if (!/^https?:\/\/[^/?#\\@\s]+$/i.test(value))
    return null

  try {
    return new URL(value).origin
  }
  catch {
    return null
  }
}

export function parseEmbedConfig(search: string) {
  const params = new URLSearchParams(search)
  const enabled = params.get('embed') === '1'
  const origins = params.getAll('targetOrigin')
  const targetOrigin = enabled && origins.length === 1 ? parseHttpOrigin(origins[0]!) : null
  const bridgeEnabled = enabled && (origins.length === 0 || targetOrigin !== null)

  return { enabled, bridgeEnabled, targetOrigin }
}

export function getEmbedConfig() {
  return parseEmbedConfig(typeof window === 'undefined' ? '' : window.location.search)
}
