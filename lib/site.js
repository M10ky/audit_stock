const normalizeSiteUrl = (value) =>
  typeof value === 'string' ? value.trim().replace(/\/+$/, '') : ''

export function getSiteUrl() {
  return normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL)
}

export function getAuthRedirectUrl() {
  const siteUrl = getSiteUrl()
  return siteUrl ? `${siteUrl}/auth/reset` : null
}
