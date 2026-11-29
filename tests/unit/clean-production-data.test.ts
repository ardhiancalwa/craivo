import { describe, it, expect, vi } from 'vitest'
import { parseArgs, executeCleanProductionData } from '../../scripts/clean-production-data'

describe('Clean Production Data Utility Unit Tests', () => {
  describe('CLI Options Parser (parseArgs)', () => {
    it('defaults to Mode B (all-except-users) with safety flags', () => {
      const opts = parseArgs([])
      expect(opts.mode).toBe('all-except-users')
      expect(opts.dryRun).toBe(false)
      expect(opts.force).toBe(false)
      expect(opts.skipBackup).toBe(false)
    })

    it('correctly sets dry-run flag', () => {
      const opts = parseArgs(['--dry-run'])
      expect(opts.dryRun).toBe(true)
      expect(opts.mode).toBe('all-except-users')
    })

    it('correctly sets mode to transactions-only when specified', () => {
      const opts = parseArgs(['--mode=transactions-only', '--force'])
      expect(opts.mode).toBe('transactions-only')
      expect(opts.force).toBe(true)
    })

    it('correctly sets skip-backup flag', () => {
      const opts = parseArgs(['--no-backup'])
      expect(opts.skipBackup).toBe(true)
    })
  })

  describe('Dry-Run Execution Safety', () => {
    it('executes dry-run without calling any delete or update methods', async () => {
      const mockPrisma: any = {
        staffUser: {
          findMany: vi.fn().mockResolvedValue([
            { id: '1', username: 'admin', displayName: 'Admin', role: 'ADMIN', isActive: true },
          ]),
          count: vi.fn().mockResolvedValue(1),
          deleteMany: vi.fn(),
          delete: vi.fn(),
        },
        cravioConfig: {
          findFirst: vi.fn().mockResolvedValue({ id: 'cfg-1', name: 'H2/Coffee' }),
          updateMany: vi.fn(),
        },
        order: { count: vi.fn().mockResolvedValue(10), deleteMany: vi.fn() },
        orderItem: { count: vi.fn().mockResolvedValue(25), deleteMany: vi.fn() },
        orderItemModifier: { count: vi.fn().mockResolvedValue(5), deleteMany: vi.fn() },
        paymentAttempt: { count: vi.fn().mockResolvedValue(10), deleteMany: vi.fn() },
        guestSession: { count: vi.fn().mockResolvedValue(8), deleteMany: vi.fn() },
        idempotencyRecord: { count: vi.fn().mockResolvedValue(10), deleteMany: vi.fn() },
        auditLog: { count: vi.fn().mockResolvedValue(50), deleteMany: vi.fn() },
        manualRefundRecord: { count: vi.fn().mockResolvedValue(0), deleteMany: vi.fn() },
        printLog: { count: vi.fn().mockResolvedValue(5), deleteMany: vi.fn() },
        rateLimitRecord: { count: vi.fn().mockResolvedValue(2), deleteMany: vi.fn() },
        outboxEvent: { count: vi.fn().mockResolvedValue(10), deleteMany: vi.fn() },
        cashflowProfile: { count: vi.fn().mockResolvedValue(1), update: vi.fn() },
        table: { count: vi.fn().mockResolvedValue(12), deleteMany: vi.fn() },
        category: { count: vi.fn().mockResolvedValue(3), deleteMany: vi.fn() },
        tag: { count: vi.fn().mockResolvedValue(5), deleteMany: vi.fn() },
        menuItem: { count: vi.fn().mockResolvedValue(20), deleteMany: vi.fn(), updateMany: vi.fn() },
        menuImage: { count: vi.fn().mockResolvedValue(40), deleteMany: vi.fn() },
        modifierGroup: { count: vi.fn().mockResolvedValue(8), deleteMany: vi.fn() },
        modifierOption: { count: vi.fn().mockResolvedValue(20), deleteMany: vi.fn() },
        quizQuestion: { count: vi.fn().mockResolvedValue(3), deleteMany: vi.fn() },
        quizOption: { count: vi.fn().mockResolvedValue(6), deleteMany: vi.fn() },
        $transaction: vi.fn(),
      }

      const result = await executeCleanProductionData(
        { mode: 'all-except-users', dryRun: true, force: false, skipBackup: false },
        mockPrisma
      )

      expect(result.success).toBe(true)
      expect(result.dryRun).toBe(true)
      // Pastikan tidak ada transaksi dan mutasi apapun
      expect(mockPrisma.$transaction).not.toHaveBeenCalled()
      expect(mockPrisma.staffUser.deleteMany).not.toHaveBeenCalled()
      expect(mockPrisma.staffUser.delete).not.toHaveBeenCalled()
      expect(mockPrisma.order.deleteMany).not.toHaveBeenCalled()
      expect(mockPrisma.menuItem.deleteMany).not.toHaveBeenCalled()
    })
  })

  describe('Staff and Quiz Preservation Invariant', () => {
    it('never calls delete on staffUser or quiz models during transaction', async () => {
      const mockTx: any = {
        orderItemModifier: { deleteMany: vi.fn().mockResolvedValue({ count: 5 }) },
        orderItem: { deleteMany: vi.fn().mockResolvedValue({ count: 20 }) },
        paymentAttempt: { deleteMany: vi.fn().mockResolvedValue({ count: 10 }) },
        manualRefundRecord: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
        printLog: { deleteMany: vi.fn().mockResolvedValue({ count: 4 }) },
        rateLimitRecord: { deleteMany: vi.fn().mockResolvedValue({ count: 2 }) },
        auditLog: { deleteMany: vi.fn().mockResolvedValue({ count: 30 }) },
        order: { deleteMany: vi.fn().mockResolvedValue({ count: 10 }) },
        guestSession: { deleteMany: vi.fn().mockResolvedValue({ count: 5 }) },
        idempotencyRecord: { deleteMany: vi.fn().mockResolvedValue({ count: 8 }) },
        outboxEvent: { deleteMany: vi.fn().mockResolvedValue({ count: 12 }) },
        menuItemModifierGroup: { deleteMany: vi.fn().mockResolvedValue({ count: 8 }) },
        modifierOption: { deleteMany: vi.fn() },
        modifierGroup: { count: vi.fn().mockResolvedValue(6), deleteMany: vi.fn() },
        menuItemTag: { deleteMany: vi.fn().mockResolvedValue({ count: 10 }) },
        menuImage: { deleteMany: vi.fn().mockResolvedValue({ count: 30 }) },
        menuItem: { deleteMany: vi.fn().mockResolvedValue({ count: 22 }) },
        category: { count: vi.fn().mockResolvedValue(3), createMany: vi.fn(), deleteMany: vi.fn() },
        table: { deleteMany: vi.fn().mockResolvedValue({ count: 13 }) },
        cashflowProfile: {
          findFirst: vi.fn().mockResolvedValue({ id: 'cf-1' }),
          update: vi.fn().mockResolvedValue({ id: 'cf-1' }),
        },
        cravioConfig: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        staffUser: {
          count: vi.fn().mockResolvedValue(3),
          deleteMany: vi.fn(),
          delete: vi.fn(),
        },
        quizQuestion: {
          count: vi.fn().mockResolvedValue(3),
          deleteMany: vi.fn(),
          delete: vi.fn(),
        },
      }

      const mockPrisma: any = {
        staffUser: {
          findMany: vi.fn().mockResolvedValue([
            { id: '1', username: 'admin', displayName: 'Admin', role: 'ADMIN', isActive: true },
            { id: '2', username: 'kasir', displayName: 'Kasir', role: 'CASHIER', isActive: true },
            { id: '3', username: 'barista', displayName: 'Barista', role: 'BARISTA', isActive: true },
          ]),
          count: vi.fn().mockResolvedValue(3),
        },
        cravioConfig: {
          findFirst: vi.fn().mockResolvedValue({ id: 'cfg-1', name: 'Craivo', tagline: 'Your craving, Perfectly Matched' }),
        },
        order: { count: vi.fn().mockResolvedValue(10) },
        orderItem: { count: vi.fn().mockResolvedValue(25) },
        orderItemModifier: { count: vi.fn().mockResolvedValue(5) },
        paymentAttempt: { count: vi.fn().mockResolvedValue(10) },
        guestSession: { count: vi.fn().mockResolvedValue(8) },
        idempotencyRecord: { count: vi.fn().mockResolvedValue(10) },
        auditLog: { count: vi.fn().mockResolvedValue(50) },
        manualRefundRecord: { count: vi.fn().mockResolvedValue(0) },
        printLog: { count: vi.fn().mockResolvedValue(5) },
        rateLimitRecord: { count: vi.fn().mockResolvedValue(2) },
        outboxEvent: { count: vi.fn().mockResolvedValue(10) },
        cashflowProfile: { count: vi.fn().mockResolvedValue(1) },
        table: { count: vi.fn().mockResolvedValue(12) },
        category: { count: vi.fn().mockResolvedValue(3) },
        tag: { count: vi.fn().mockResolvedValue(5) },
        menuItem: { count: vi.fn().mockResolvedValue(20) },
        menuImage: { count: vi.fn().mockResolvedValue(40) },
        modifierGroup: { count: vi.fn().mockResolvedValue(8) },
        modifierOption: { count: vi.fn().mockResolvedValue(20) },
        quizQuestion: { count: vi.fn().mockResolvedValue(3) },
        quizOption: { count: vi.fn().mockResolvedValue(6) },
        $transaction: vi.fn(async (cb: any) => cb(mockTx)),
      }

      const res = await executeCleanProductionData(
        { mode: 'all-except-users', dryRun: false, force: true, skipBackup: true },
        mockPrisma
      )

      expect(res.success).toBe(true)
      expect(mockTx.staffUser.deleteMany).not.toHaveBeenCalled()
      expect(mockTx.staffUser.delete).not.toHaveBeenCalled()
      expect(mockTx.quizQuestion.deleteMany).not.toHaveBeenCalled()
      expect(mockTx.quizQuestion.delete).not.toHaveBeenCalled()
      expect(mockTx.category.deleteMany).not.toHaveBeenCalled()
      expect(mockTx.modifierGroup.deleteMany).not.toHaveBeenCalled()
      expect(mockTx.modifierOption.deleteMany).not.toHaveBeenCalled()
      expect(mockTx.cravioConfig.updateMany).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'Craivo',
        }),
      })
      expect(res.summary?.preservedStaffCount).toBe(3)
      expect(res.summary?.preservedQuizCount).toBe(3)
      expect(res.summary?.preservedCategoryCount).toBe(3)
      expect(res.summary?.preservedModifierGroupCount).toBe(6)
    })
  })
})
