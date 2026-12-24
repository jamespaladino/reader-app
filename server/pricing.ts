// Prices and model choices live in pricing.json so they can change without touching code.
import pricing from './pricing.json' with { type: 'json' }
import type { ModelTier } from '../src/ai/types.ts'

export type Rates = { input: number; output: number; cacheWrite: number; cacheRead: number }
export type TierConfig = { model: string; maxOutputTokens: number; effort: 'low' | 'medium' | 'high'
  // False makes it start writing at once. Otherwise Haiku 5.5 thinks first, and nothing arrives until it has.
  thinking?: false }
export type TokenCounts = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }

// `batch` is for the Suggestions page's jobs, which answer about many books at once, and `summary` for the
// sentence or two shown while they're being found.
export const tiers = pricing.tiers as Record<ModelTier | 'batch' | 'summary', TierConfig>
const models = pricing.models as Record<string, Rates>

export function ratesFor(model: string) {
  const rates = models[model]
  if (!rates) throw new Error(`No prices configured for ${model}. Add it to server/pricing.json.`)
  return rates
}

export function hasRates(model: string) {
  try { ratesFor(model); return true } catch { return false }
}

// The provider's output count already includes reasoning tokens, and its input count excludes cached tokens,
// so each token is priced exactly once.
export function costOf(model: string, tokens: TokenCounts) {
  const rates = ratesFor(model)
  return (tokens.inputTokens * rates.input + tokens.outputTokens * rates.output
    + tokens.cacheReadTokens * rates.cacheRead + tokens.cacheWriteTokens * rates.cacheWrite) / 1_000_000
}

// The most a request can cost: every input character counted as a token (real text averages three to four
// characters a token), priced at the higher of the input and cache-write rates, plus the full output allowance.
export function worstCaseCost(model: string, inputChars: number, maxOutputTokens: number) {
  const rates = ratesFor(model)
  return (inputChars * Math.max(rates.input, rates.cacheWrite) + maxOutputTokens * rates.output) / 1_000_000
}
