import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock drizzle query builder chain
const mockReturning = vi.fn()
const mockWhere = vi.fn(() => ({ returning: mockReturning }))
const mockSet = vi.fn(() => ({ where: mockWhere }))
const mockValues = vi.fn(() => ({ returning: mockReturning }))
const mockInsert = vi.fn(() => ({ values: mockValues }))
const mockUpdate = vi.fn(() => ({ set: mockSet }))
const mockDeleteReturning = vi.fn(() => [] as unknown[])
const mockDeleteWhere = vi.fn(() => ({ returning: mockDeleteReturning }))
const mockDelete = vi.fn(() => ({ where: mockDeleteWhere }))

// Mock select chain for setActivePhase's phase lookup
const mockSelectWhere = vi.fn()
const mockSelectFrom = vi.fn(() => ({ where: mockSelectWhere }))
const mockSelect = vi.fn(() => ({ from: mockSelectFrom }))

// Track all update calls to verify deactivate-by-timeframe then activate-one sequence
let updateCallLog: Array<{ setArg: unknown; whereArg?: unknown }>

vi.mock('@/db', () => ({
  db: {
    insert: (...args: unknown[]) => mockInsert(...args),
    select: (...args: unknown[]) => mockSelect(...args),
    update: (...args: unknown[]) => {
      const setFn = vi.fn((setArg: unknown) => {
        const entry: { setArg: unknown; whereArg?: unknown } = { setArg }
        updateCallLog.push(entry)
        return {
          where: vi.fn((whereArg: unknown) => {
            entry.whereArg = whereArg
            return { returning: mockReturning }
          }),
          returning: mockReturning,
        }
      })
      mockUpdate(...args)
      return { set: setFn }
    },
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}))

vi.mock('@/db/schema', () => ({
  growthPhases: { id: 'growthPhases.id', isActive: 'growthPhases.isActive', timeframe: 'growthPhases.timeframe', phaseId: 'growthPhases.phaseId' },
}))

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((col, val) => ({ col, val })),
  and: vi.fn((...args) => ({ and: args })),
  isNull: vi.fn((col) => ({ isNull: col })),
}))

const mockGetActiveBusinessPhase = vi.fn()
const mockGetBusinessPhase = vi.fn()
vi.mock('@/server/queries/business-phases', () => ({
  getActiveBusinessPhase: () => mockGetActiveBusinessPhase(),
  getBusinessPhase: (id: number) => mockGetBusinessPhase(id),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('../focus-history', () => ({
  recordFocusHistory: vi.fn(),
  ensureBaseline: vi.fn(),
}))

import { createPhase, updatePhase, setActivePhase, deletePhase } from '../growth-phases'
import { revalidatePath } from 'next/cache'
import { growthPhases } from '@/db/schema'
import { ensureBaseline, recordFocusHistory } from '../focus-history'

describe('growth-phases actions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    updateCallLog = []
    mockReturning.mockResolvedValue([{ id: 1, name: 'Phase 1' }])
    mockGetActiveBusinessPhase.mockResolvedValue({ id: 1, name: 'Business 1', isActive: true })
    mockGetBusinessPhase.mockImplementation(async (id: number) => (id === 2 ? { id: 2, name: 'Business 2', isActive: false } : null))
  })

  describe('createPhase', () => {
    it('inserts with provided name, description, focusAreas, and timeframe', async () => {
      const data = {
        name: 'Growth Phase',
        description: 'Description',
        focusAreas: 'Sales, Marketing',
        timeframe: '90_day',
      }

      await createPhase(data)

      expect(mockInsert).toHaveBeenCalledWith(growthPhases)
      expect(mockValues).toHaveBeenCalledWith({
        name: 'Growth Phase',
        description: 'Description',
        focusAreas: 'Sales, Marketing',
        timeframe: '90_day',
        phaseId: 1,
      })
    })

    it('adds the goal to the given business phase instead of the active one', async () => {
      await createPhase({ name: 'Later goal', phaseId: 2 })

      expect(mockValues).toHaveBeenCalledWith(expect.objectContaining({ phaseId: 2 }))
    })

    it('rejects an unknown business phase', async () => {
      await expect(createPhase({ name: 'X', phaseId: 99 })).rejects.toThrow('Business phase not found')
      expect(mockInsert).not.toHaveBeenCalled()
    })

    it('sets description and focusAreas to null, timeframe to 90_day when not provided', async () => {
      await createPhase({ name: 'Minimal Phase' })

      expect(mockValues).toHaveBeenCalledWith({
        name: 'Minimal Phase',
        description: null,
        focusAreas: null,
        timeframe: '90_day',
        phaseId: 1,
      })
    })

    it('revalidates /settings path', async () => {
      await createPhase({ name: 'Test' })

      expect(revalidatePath).toHaveBeenCalledWith('/settings')
      expect(revalidatePath).toHaveBeenCalledTimes(1)
    })

    it('returns the first element from returning', async () => {
      const row = { id: 5, name: 'New Phase' }
      mockReturning.mockResolvedValueOnce([row])

      const result = await createPhase({ name: 'New Phase' })
      expect(result).toEqual(row)
    })

    it('stores the baseline first, then records the new goal in focus history', async () => {
      mockReturning.mockResolvedValueOnce([{ id: 7, name: 'Goal', description: null, focusAreas: null, timeframe: '90_day', isActive: false, phaseId: 1 }])

      await createPhase({ name: 'Goal' })

      expect(ensureBaseline).toHaveBeenCalledWith('goal')
      expect(recordFocusHistory).toHaveBeenCalledWith('goal', '7', 'created', {
        name: 'Goal', description: null, focusAreas: null, timeframe: '90_day', isActive: false, phaseId: 1,
      })
    })
  })

  describe('timeframe validation', () => {
    it('keeps the next_phase timeframe on create', async () => {
      await createPhase({ name: 'Scale to 6 clients', timeframe: 'next_phase' })

      expect(mockValues).toHaveBeenCalledWith(expect.objectContaining({ timeframe: 'next_phase' }))
    })

    it('falls back to 90_day for an unknown timeframe on create', async () => {
      await createPhase({ name: 'X', timeframe: 'someday' })

      expect(mockValues).toHaveBeenCalledWith(expect.objectContaining({ timeframe: '90_day' }))
    })

    it('ignores an unknown timeframe on update', async () => {
      await updatePhase(2, { name: 'Y', timeframe: 'someday' })

      expect(updateCallLog[0].setArg).toEqual({ name: 'Y' })
    })
  })

  describe('updatePhase', () => {
    it('updates specific fields for a given phase id', async () => {
      await updatePhase(2, { name: 'Updated', description: 'New desc' })

      expect(mockUpdate).toHaveBeenCalledWith(growthPhases)
      // Verify the set arg includes the fields
      expect(updateCallLog[0].setArg).toEqual({ name: 'Updated', description: 'New desc' })
    })

    it('filters by phase id', async () => {
      await updatePhase(3, { name: 'X' })

      expect(updateCallLog[0].whereArg).toEqual({ col: 'growthPhases.id', val: 3 })
    })

    it('revalidates /settings and /focus paths', async () => {
      await updatePhase(1, { name: 'Y' })

      expect(revalidatePath).toHaveBeenCalledWith('/settings')
      expect(revalidatePath).toHaveBeenCalledWith('/focus')
    })

    it('records the updated goal in focus history', async () => {
      await updatePhase(1, { name: 'Y' })

      expect(recordFocusHistory).toHaveBeenCalledWith('goal', '1', 'updated', expect.objectContaining({ name: 'Phase 1' }))
    })
  })

  describe('setActivePhase', () => {
    beforeEach(() => {
      // Mock the select query to return a phase with a timeframe
      mockSelectWhere.mockResolvedValue([{ id: 4, name: 'Phase 4', timeframe: '90_day', phaseId: 1 }])
    })

    it('first selects the phase to determine its timeframe', async () => {
      await setActivePhase(4)

      expect(mockSelect).toHaveBeenCalled()
      expect(mockSelectFrom).toHaveBeenCalledWith(growthPhases)
      expect(mockSelectWhere).toHaveBeenCalledWith({ col: 'growthPhases.id', val: 4 })
    })

    it('makes two update calls: deactivate by timeframe, then activate one', async () => {
      await setActivePhase(4)

      expect(updateCallLog).toHaveLength(2)
    })

    it('first deactivates goals with the same timeframe in the same business phase', async () => {
      await setActivePhase(4)

      expect(updateCallLog[0].setArg).toEqual({ isActive: false })
      expect(updateCallLog[0].whereArg).toEqual({
        and: [
          { col: 'growthPhases.timeframe', val: '90_day' },
          { col: 'growthPhases.phaseId', val: 1 },
        ],
      })
    })

    it('then activates the selected phase with isActive: true', async () => {
      await setActivePhase(4)

      expect(updateCallLog[1].setArg).toEqual({ isActive: true })
      expect(updateCallLog[1].whereArg).toEqual({ col: 'growthPhases.id', val: 4 })
    })

    it('records the new goal as activated and the one it replaces as deactivated', async () => {
      mockSelectWhere
        .mockResolvedValueOnce([{ id: 4, name: 'Phase 4', timeframe: '90_day', isActive: false }])
        .mockResolvedValueOnce([{ id: 2, name: 'Phase 2', timeframe: '90_day', isActive: true }])

      await setActivePhase(4)

      expect(recordFocusHistory).toHaveBeenCalledWith('goal', '2', 'deactivated', expect.objectContaining({ isActive: false }))
      expect(recordFocusHistory).toHaveBeenCalledWith('goal', '4', 'activated', expect.objectContaining({ name: 'Phase 4', isActive: true }))
    })

    it('does nothing if the phase is not found', async () => {
      mockSelectWhere.mockResolvedValueOnce([])

      await setActivePhase(999)

      expect(updateCallLog).toHaveLength(0)
      expect(revalidatePath).not.toHaveBeenCalled()
      expect(recordFocusHistory).not.toHaveBeenCalled()
    })

    it('revalidates /settings and /focus', async () => {
      mockSelectWhere.mockResolvedValue([{ id: 1, name: 'Phase 1', timeframe: '90_day' }])

      await setActivePhase(1)

      expect(revalidatePath).toHaveBeenCalledWith('/settings')
      expect(revalidatePath).toHaveBeenCalledWith('/focus')
    })
  })

  describe('deletePhase', () => {
    it('calls db.delete with the growthPhases table', async () => {
      await deletePhase(2)

      expect(mockDelete).toHaveBeenCalledWith(growthPhases)
      expect(mockDeleteWhere).toHaveBeenCalledWith({ col: 'growthPhases.id', val: 2 })
    })

    it('records the deleted goal in focus history', async () => {
      mockDeleteReturning.mockReturnValueOnce([{ id: 2, name: 'Old goal', description: null, focusAreas: null, timeframe: '180_day', isActive: true }])

      await deletePhase(2)

      expect(recordFocusHistory).toHaveBeenCalledWith('goal', '2', 'deleted', expect.objectContaining({ name: 'Old goal' }))
    })

    it('revalidates /settings path only', async () => {
      await deletePhase(1)

      expect(revalidatePath).toHaveBeenCalledWith('/settings')
      expect(revalidatePath).toHaveBeenCalledTimes(1)
    })
  })
})
