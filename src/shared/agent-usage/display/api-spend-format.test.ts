import { describe, expect, it } from 'vitest'
import { formatApiSpend } from './api-spend-format'

const spend = (costUsd: number | null, partlyUnpriced = false, tokens = 1_234_567) => ({
  day: '2026-12-10',
  costUsd,
  partlyUnpriced,
  tokens,
  pricesKnown: true
})

describe('formatApiSpend', () => {
  it('retains provider cents, distinguishes absent readings and avoids a false estimate', () => {
    const billed = (costUsd: number, capUsd: number | null) =>
      formatApiSpend(
        {
          ...spend(costUsd, false, 0),
          openAiBilling: { state: 'ready', capUsd, updatedAt: 0, blocking: false }
        },
        'en-US'
      )
    expect(billed(1234.56, 2000).amount).toBe('$1,234.56 / $2,000.00')
    expect(billed(0, null)).toEqual({
      amount: '$0.00',
      tokens: false,
      idle: false,
      billing: 'ready'
    })
    expect(billed(0.0001, 1).amount).toBe('<$0.01 / $1.00')
    expect(formatApiSpend({ ...spend(null), openAiBilling: { state: 'unavailable' } }).amount).toBe(
      '—'
    )
  })

  it('rounds at the chip boundaries', () => {
    const amounts = [0.004, 0.005, 4.2, 99.994, 99.996, 999.49, 999.5, 1234, 12_345]
    expect(amounts.map((cost) => formatApiSpend(spend(cost), 'en-US').amount)).toEqual([
      '<$0.01',
      '~$0.01',
      '~$4.20',
      '~$99.99',
      '~$100',
      '~$999',
      '~$1.0k',
      '~$1.2k',
      '~$12.3k'
    ])
  })

  it('marks a lower bound only when part of today has no price', () => {
    expect(formatApiSpend(spend(4.2, true), 'en-US').amount).toBe('~$4.20+')
    expect(formatApiSpend(spend(0.001, true), 'en-US').amount).toBe('<$0.01+')
  })

  it('falls back to tokens when nothing is priced, and to $0 or 0 tokens when nothing ran', () => {
    expect(formatApiSpend(spend(null), 'en-US')).toEqual({
      amount: '1.2M',
      tokens: true,
      idle: false
    })
    expect(formatApiSpend(spend(null, false, 0), 'en-US')).toEqual({
      amount: '$0',
      tokens: false,
      idle: true
    })
    expect(formatApiSpend({ ...spend(null, false, 0), pricesKnown: false }, 'en-US')).toEqual({
      amount: '0',
      tokens: true,
      idle: true
    })
  })
})
