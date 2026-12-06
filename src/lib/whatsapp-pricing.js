// Meta's per-message charge for messages to Indian (+91) numbers, before GST.
// Meta bills the merchant's own WhatsApp account directly, not Zavo. Rates
// change about every six months - update from Meta's rate card:
// https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
// Last checked 2026-12-06 (card effective 2026-10-01).
export const WA_RATES_INR = {
  MARKETING: 0.8631,
  UTILITY: 0.115,
  AUTHENTICATION: 0.115,
}
const GST = 0.18

export function perMessageInr(category) {
  const rate = WA_RATES_INR[String(category || 'MARKETING').toUpperCase()] ?? WA_RATES_INR.MARKETING
  return rate * (1 + GST)
}

export function estimateInr(count, category) {
  return Math.max(0, count || 0) * perMessageInr(category)
}

export function formatInr(amount) {
  if (amount < 1) return `₹${amount.toFixed(2)}`
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}
