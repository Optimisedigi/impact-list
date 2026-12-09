import { describe, it, expect } from 'vitest'
import { rankReason, buildFocusOrder, groupTasksByFocus, type RankCandidate } from '../focus-rank'

const weekBounds = { start: '2026-03-02T00:00:00.000Z', end: '2026-03-08T23:59:59.999Z' }

function cand(overrides: Partial<RankCandidate> = {}): RankCandidate {
  return { toComplete: null, deadline: null, starredAt: null, ...overrides }
}

describe('rankReason', () => {
  it('top card marked today', () => {
    expect(rankReason(cand({ toComplete: 'today' }), { isTop: true, weekBounds })).toEqual({ rule: 'today', label: 'You marked Today' })
  })
  it('top card without today flag is a leverage fill', () => {
    expect(rankReason(cand({ starredAt: '2026-03-01' }), { isTop: true, weekBounds }).rule).toBe('leverage')
  })
  it('queue: today beats starred, starred beats this_week and deadline', () => {
    expect(rankReason(cand({ toComplete: 'today', starredAt: 'x' }), { isTop: false, weekBounds }).rule).toBe('today')
    expect(rankReason(cand({ toComplete: 'this_week', starredAt: 'x' }), { isTop: false, weekBounds }).rule).toBe('starred')
    expect(rankReason(cand({ toComplete: 'this_week', deadline: '2026-03-03' }), { isTop: false, weekBounds }).rule).toBe('this_week')
  })
  it('queue: due this week, inclusive of week edges', () => {
    expect(rankReason(cand({ deadline: '2026-03-02' }), { isTop: false, weekBounds }).rule).toBe('due_this_week')
    expect(rankReason(cand({ deadline: '2026-03-08' }), { isTop: false, weekBounds }).rule).toBe('due_this_week')
    expect(rankReason(cand({ deadline: '2026-03-09' }), { isTop: false, weekBounds }).rule).toBe('other')
  })
})

const t = (id: number, unnumberedInFocus: string | null = null) => ({ id, unnumberedInFocus })

describe('buildFocusOrder', () => {
  it('numbers top cards then the queue, skipping duplicates and unnumbered tasks', () => {
    const order = buildFocusOrder([t(5), t(2), t(9)], [t(2), t(7), t(3, 'x'), t(1)])
    expect(order.ids).toEqual([5, 2, 9, 7, 1])
    expect(order.positions).toEqual({ 5: 1, 2: 2, 9: 3, 7: 4, 1: 5 })
    expect(order.topCount).toBe(3)
    expect(order.unnumberedIds).toEqual([3])
  })
})

describe('groupTasksByFocus', () => {
  it('groups into Now, Up next, This week and Not on Focus in focus order', () => {
    const order = buildFocusOrder([t(5), t(2), t(9)], [t(7), t(1), t(3, 'x')])
    const tasks = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => ({ id }))
    const groups = groupTasksByFocus(tasks, order)
    expect(groups.map((g) => [g.key, g.tasks.map((x) => x.id)])).toEqual([
      ['now', [5]],
      ['next', [2, 9]],
      ['week', [7, 1, 3]],
      ['none', [4, 6, 8]],
    ])
  })
  it('drops empty groups (e.g. filtered out)', () => {
    const order = buildFocusOrder([t(5)], [])
    expect(groupTasksByFocus([{ id: 4 }], order).map((g) => g.key)).toEqual(['none'])
  })
})
