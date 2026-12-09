import { describe, it, expect } from 'vitest'
import { isOnFocusBoard, daysLate, lateLabel, type FocusBoardCandidate } from '../focus-utils'

const weekBounds = { start: '2026-03-02T00:00:00.000Z', end: '2026-03-08T23:59:59.999Z' }

function task(overrides: Partial<FocusBoardCandidate> = {}): FocusBoardCandidate {
  return {
    status: 'not_started',
    toComplete: null,
    deadline: null,
    dismissedFromFocus: null,
    starredAt: null,
    ...overrides,
  }
}

describe('isOnFocusBoard', () => {
  const cases: Array<{
    name: string
    overrides: Partial<FocusBoardCandidate>
    expected: boolean
  }> = [
    {
      name: 'starred task without dates is on the board',
      overrides: { starredAt: '2026-03-01T00:00:00.000Z' },
      expected: true,
    },
    {
      name: 'task marked today is on the board',
      overrides: { toComplete: 'today' },
      expected: true,
    },
    {
      name: 'task marked this_week is on the board',
      overrides: { toComplete: 'this_week' },
      expected: true,
    },
    {
      name: 'task due within the week is on the board',
      overrides: { deadline: '2026-03-05' },
      expected: true,
    },
    {
      name: 'deadline on the first day of the week is on the board',
      overrides: { deadline: '2026-03-02' },
      expected: true,
    },
    {
      name: 'deadline on the last day of the week is on the board',
      overrides: { deadline: '2026-03-08' },
      expected: true,
    },
    {
      name: 'deadline before this week is not on the board',
      overrides: { deadline: '2026-03-01' },
      expected: false,
    },
    {
      name: 'deadline after this week is not on the board',
      overrides: { deadline: '2026-03-09' },
      expected: false,
    },
    {
      name: 'task with no dates and no star is not on the board',
      overrides: {},
      expected: false,
    },
    {
      name: 'marked next_2_days without a deadline is not on the board',
      overrides: { toComplete: 'next_2_days' },
      expected: false,
    },
    {
      name: 'completed task is not on the board',
      overrides: { toComplete: 'today', status: 'done' },
      expected: false,
    },
    {
      name: 'dismissed task is not on the board',
      overrides: {
        toComplete: 'today',
        dismissedFromFocus: '2026-03-01T00:00:00.000Z',
      },
      expected: false,
    },
    {
      name: 'dismissed task with a leftover star is not on the board',
      overrides: {
        starredAt: '2026-03-01T00:00:00.000Z',
        dismissedFromFocus: '2026-03-02T00:00:00.000Z',
      },
      expected: false,
    },
  ]

  it.each(cases)('$name', ({ overrides, expected }) => {
    expect(isOnFocusBoard(task(overrides), weekBounds)).toBe(expected)
  })
})

describe('daysLate', () => {
  it('counts whole days past the deadline', () => {
    expect(daysLate('2026-11-14', '2026-12-09')).toBe(25)
    expect(daysLate('2026-12-08', '2026-12-09')).toBe(1)
  })

  it('is zero for today, future or missing deadlines', () => {
    expect(daysLate('2026-12-09', '2026-12-09')).toBe(0)
    expect(daysLate('2026-12-20', '2026-12-09')).toBe(0)
    expect(daysLate(null, '2026-12-09')).toBe(0)
  })

  it('crosses daylight-saving and month boundaries cleanly', () => {
    expect(daysLate('2026-03-28', '2026-04-02')).toBe(5)
  })
})

describe('lateLabel', () => {
  it('reads as date then days late', () => {
    expect(lateLabel('2026-11-14', '2026-12-09')).toBe('14 Nov, 25 days late')
    expect(lateLabel('2026-12-08', '2026-12-09')).toBe('8 Dec, 1 day late')
  })

  it('is null when not late', () => {
    expect(lateLabel('2026-12-09', '2026-12-09')).toBeNull()
  })
})
