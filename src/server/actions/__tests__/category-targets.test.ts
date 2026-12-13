import { describe, it, expect, vi, beforeEach } from 'vitest'

let existingRows: unknown[]
const mockWhere = vi.fn(() => Promise.resolve(existingRows))
const mockFrom = vi.fn(() => ({ where: mockWhere }))
const mockOnConflict = vi.fn()
const mockValues = vi.fn(() => ({ onConflictDoUpdate: mockOnConflict }))
const mockInsert = vi.fn(() => ({ values: mockValues }))

vi.mock('@/db', () => ({
  db: {
    select: () => ({ from: mockFrom }),
    insert: (...args: unknown[]) => mockInsert(...args),
  },
}))

vi.mock('@/db/schema', () => ({
  phaseCategoryTargets: { phaseId: 'pct.phaseId', category: 'pct.category' },
}))

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((col, val) => ({ col, val })),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('../focus-history', () => ({
  recordFocusHistory: vi.fn(),
  ensureBaseline: vi.fn(),
}))

const mockGetActiveBusinessPhase = vi.fn()
const mockGetBusinessPhase = vi.fn()
vi.mock('@/server/queries/business-phases', () => ({
  getActiveBusinessPhase: () => mockGetActiveBusinessPhase(),
  getBusinessPhase: (id: number) => mockGetBusinessPhase(id),
}))

import { getCurrentTargets, upsertCategoryTargets } from '../category-targets'
import { revalidatePath } from 'next/cache'
import { recordFocusHistory } from '../focus-history'

const valid = [
  { category: 'admin', targetPercentage: 50 },
  { category: 'client_delivery', targetPercentage: 50 },
]

describe('category-targets actions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    existingRows = []
    mockGetActiveBusinessPhase.mockResolvedValue({ id: 1, name: 'Phase 1', isActive: true })
    mockGetBusinessPhase.mockImplementation(async (id: number) => (id === 1 || id === 2 ? { id } : null))
  })

  describe('upsertCategoryTargets', () => {
    it('throws an error when target percentages do not sum to 100', async () => {
      const targets = [
        { category: 'admin', targetPercentage: 30 },
        { category: 'client_delivery', targetPercentage: 20 },
      ]

      await expect(upsertCategoryTargets(targets, 1)).rejects.toThrow('Targets must sum to 100%, got 50%')
    })

    it('throws with correct sum in message when sum exceeds 100', async () => {
      const targets = [
        { category: 'admin', targetPercentage: 60 },
        { category: 'client_delivery', targetPercentage: 50 },
      ]

      await expect(upsertCategoryTargets(targets, 1)).rejects.toThrow('Targets must sum to 100%, got 110%')
    })

    it('writes nothing when sum is invalid', async () => {
      await expect(upsertCategoryTargets([{ category: 'admin', targetPercentage: 50 }], 1)).rejects.toThrow()

      expect(mockInsert).not.toHaveBeenCalled()
      expect(recordFocusHistory).not.toHaveBeenCalled()
    })

    it('rejects an unknown business phase', async () => {
      await expect(upsertCategoryTargets(valid, 99)).rejects.toThrow('Business phase not found')
      expect(mockInsert).not.toHaveBeenCalled()
    })

    it('upserts every category into the given phase and revalidates', async () => {
      await upsertCategoryTargets(valid, 2)

      expect(mockInsert).toHaveBeenCalledTimes(2)
      expect(mockValues).toHaveBeenCalledWith(expect.objectContaining({ phaseId: 2, category: 'admin', targetPercentage: 50 }))
      expect(mockOnConflict).toHaveBeenCalledWith(
        expect.objectContaining({ target: ['pct.phaseId', 'pct.category'] })
      )
      expect(revalidatePath).toHaveBeenCalledWith('/settings')
      expect(revalidatePath).toHaveBeenCalledWith('/focus')
    })

    it('records history keyed by phase id, as created when the phase had no targets', async () => {
      await upsertCategoryTargets(valid, 2)

      expect(recordFocusHistory).toHaveBeenCalledWith('category_targets', '2', 'created', {
        targets: { admin: 50, client_delivery: 50 },
      })
    })

    it('records an update when the phase already had targets', async () => {
      existingRows = [{ id: 1, phaseId: 1, category: 'admin', targetPercentage: 40 }]

      await upsertCategoryTargets(valid, 1)

      expect(recordFocusHistory).toHaveBeenCalledWith('category_targets', '1', 'updated', {
        targets: { admin: 50, client_delivery: 50 },
      })
    })
  })

  describe('getCurrentTargets', () => {
    it('reads the active business phase by default', async () => {
      existingRows = [{ id: 1, phaseId: 1, category: 'admin', targetPercentage: 100 }]

      const result = await getCurrentTargets()

      expect(mockWhere).toHaveBeenCalledWith({ col: 'pct.phaseId', val: 1 })
      expect(result).toEqual(existingRows)
    })

    it('reads a specific phase when given', async () => {
      await getCurrentTargets(2)

      expect(mockWhere).toHaveBeenCalledWith({ col: 'pct.phaseId', val: 2 })
    })

    it('returns no targets when there is no business phase', async () => {
      mockGetActiveBusinessPhase.mockResolvedValueOnce(null)

      expect(await getCurrentTargets()).toEqual([])
      expect(mockFrom).not.toHaveBeenCalled()
    })
  })
})
