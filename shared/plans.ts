export const plans = [
  { tier: 'plus', amount: 399, interval: 'month', key: 'watchpeak_plus_monthly_eur_v2' },
  { tier: 'plus', amount: 3500, interval: 'year', key: 'watchpeak_plus_yearly_eur_v2' },
  { tier: 'creator', amount: 1900, interval: 'month', key: 'watchpeak_creator_monthly_eur_v2' },
  { tier: 'studio', amount: 9900, interval: 'month', key: 'watchpeak_studio_monthly_eur_v2' },
] as const
export type Plan = (typeof plans)[number]
export const pollId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

// Attribute hosted checkout starts and paid subscriptions without cookies or free-form referrers.
const placements = ['home', 'console', 'workspace', 'campaigns', 'ratings'] as const
export function placement(value: unknown) {
  return placements.find((name) => name === value) ?? 'pricing'
}
