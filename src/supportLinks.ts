// Only link to a public profile. Never embed checkout or account URLs.
export function supportUrl(value = '') {
  const url = value.trim()
  return /^https:\/\/(?:www\.)?buymeacoffee\.com\/[A-Za-z0-9_-]+\/?$/.test(url) ? url : null
}
