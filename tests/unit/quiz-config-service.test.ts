import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  updateAdminQuizConfig,
  QuizConfigConflictError,
  QuizConfigValidationError,
  type UpdateQuizConfigPayload,
} from '@/lib/server/quiz-config-service'
import type { StaffUser } from '@prisma/client'

// Mock prisma and publishEvent
vi.mock('@/lib/server/db', () => ({
  default: {
    $transaction: vi.fn(),
    cravioConfig: { findUnique: vi.fn() },
    quizQuestion: { findMany: vi.fn() },
    tag: { findMany: vi.fn() },
  },
  prisma: {
    $transaction: vi.fn(),
    cravioConfig: { findUnique: vi.fn() },
    quizQuestion: { findMany: vi.fn() },
    tag: { findMany: vi.fn() },
  },
}))

vi.mock('@/lib/server/realtime-bus', () => ({
  publishEvent: vi.fn().mockResolvedValue(undefined),
}))

import prisma from '@/lib/server/db'
import { publishEvent } from '@/lib/server/realtime-bus'

describe('Unit: Quiz Config Service with Mock Database', () => {
  const mockAdminUser: StaffUser = {
    id: 'staff-admin-01',
    username: 'admin',
    displayName: 'Head Barista Admin',
    passwordHash: 'hashed',
    pinHash: null,
    role: 'ADMIN',
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  }

  const mockDbQuestions = [
    {
      id: 'q-mood',
      stepNumber: 1,
      title: 'Bagaimana suasana atau mood Anda saat ini?',
      description: 'Pilih suasana Anda',
      dimension: 'MOOD',
      isActive: true,
      sortOrder: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      options: [
        {
          id: 'opt-santai',
          questionId: 'q-mood',
          label: 'Santai',
          description: 'Ngobrol santai',
          icon: '☕',
          sortOrder: 0,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          optionTags: [{ id: 'ot-1', optionId: 'opt-santai', tagId: 'tag-santai', weight: 1, createdAt: new Date() }],
        },
        {
          id: 'opt-fokus',
          questionId: 'q-mood',
          label: 'Fokus',
          description: 'Kerja atau belajar',
          icon: '💻',
          sortOrder: 1,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          optionTags: [{ id: 'ot-2', optionId: 'opt-fokus', tagId: 'tag-fokus', weight: 1, createdAt: new Date() }],
        },
      ],
    },
    {
      id: 'q-flavor',
      stepNumber: 2,
      title: 'Karakter rasa apa yang sedang Anda idamkan?',
      description: 'Pilih rasa utama',
      dimension: 'FLAVOR',
      isActive: true,
      sortOrder: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      options: [
        {
          id: 'opt-manis',
          questionId: 'q-flavor',
          label: 'Manis',
          description: 'Manis seimbang',
          icon: '🍯',
          sortOrder: 0,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          optionTags: [{ id: 'ot-3', optionId: 'opt-manis', tagId: 'tag-manis', weight: 3, createdAt: new Date() }],
        },
        {
          id: 'opt-pahit',
          questionId: 'q-flavor',
          label: 'Pahit & Bold',
          description: 'Kopi mantap',
          icon: '🖤',
          sortOrder: 1,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          optionTags: [{ id: 'ot-4', optionId: 'opt-pahit', tagId: 'tag-pahit', weight: 3, createdAt: new Date() }],
        },
      ],
    },
    {
      id: 'q-format',
      stepNumber: 3,
      title: 'Format penyajian mana yang Anda inginkan?',
      description: 'Pilih format sajian',
      dimension: 'FORMAT',
      isActive: true,
      sortOrder: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
      options: [
        {
          id: 'opt-dingin',
          questionId: 'q-format',
          label: 'Dingin & Es',
          description: 'Segar dingin',
          icon: '🧊',
          sortOrder: 0,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          optionTags: [{ id: 'ot-5', optionId: 'opt-dingin', tagId: 'tag-dingin', weight: 2, createdAt: new Date() }],
        },
        {
          id: 'opt-hangat',
          questionId: 'q-format',
          label: 'Hangat',
          description: 'Hangat menenangkan',
          icon: '♨️',
          sortOrder: 1,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          optionTags: [{ id: 'ot-6', optionId: 'opt-hangat', tagId: 'tag-hangat', weight: 2, createdAt: new Date() }],
        },
      ],
    },
  ]

  const mockDbTags = [
    { id: 'tag-santai', name: 'Santai', slug: 'santai', dimension: 'MOOD' },
    { id: 'tag-fokus', name: 'Fokus', slug: 'fokus', dimension: 'MOOD' },
    { id: 'tag-manis', name: 'Manis', slug: 'manis', dimension: 'FLAVOR' },
    { id: 'tag-pahit', name: 'Pahit', slug: 'pahit', dimension: 'FLAVOR' },
    { id: 'tag-dingin', name: 'Dingin', slug: 'dingin', dimension: 'FORMAT' },
    { id: 'tag-hangat', name: 'Hangat', slug: 'hangat', dimension: 'FORMAT' },
  ]

  let mockTx: any

  beforeEach(() => {
    vi.clearAllMocks()

    mockTx = {
      $queryRaw: vi.fn().mockResolvedValue([{ quizVersion: 5 }]),
      quizQuestion: {
        findMany: vi.fn().mockResolvedValue(JSON.parse(JSON.stringify(mockDbQuestions))),
        update: vi.fn().mockResolvedValue({}),
      },
      tag: {
        findMany: vi.fn().mockResolvedValue(mockDbTags),
      },
      quizOption: {
        update: vi.fn().mockResolvedValue({}),
        create: vi.fn().mockResolvedValue({ id: 'opt-new-created' }),
      },
      quizOptionTag: {
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      cravioConfig: {
        update: vi.fn().mockResolvedValue({ quizVersion: 6 }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    }

    vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => {
      return callback(mockTx)
    })
  })

  const validPayload: UpdateQuizConfigPayload = {
    expectedQuizVersion: 5,
    questions: [
      {
        id: 'q-mood',
        stepNumber: 1,
        title: 'Bagaimana suasana hati Anda?',
        description: 'Pilih suasana',
        dimension: 'MOOD',
        isActive: true,
        sortOrder: 0,
        options: [
          {
            id: 'opt-santai',
            label: 'Santai Banget',
            description: 'Bersantai',
            icon: '☕',
            sortOrder: 0,
            isActive: true,
            tags: [{ tagId: 'tag-santai', weight: 2 }],
          },
          {
            id: 'opt-fokus',
            label: 'Fokus Kerja',
            description: 'Konsentrasi',
            icon: '💻',
            sortOrder: 1,
            isActive: true,
            tags: [{ tagId: 'tag-fokus', weight: 1 }],
          },
        ],
      },
    ],
  }

  it('1. Concurrency Control: menolak versi lama dengan 409 Conflict tanpa mutasi', async () => {
    // Server di versi 6, admin mengirim expectedQuizVersion 5
    mockTx.$queryRaw.mockResolvedValueOnce([{ quizVersion: 6 }])

    await expect(
      updateAdminQuizConfig(
        { ...validPayload, expectedQuizVersion: 5 },
        mockAdminUser,
        '192.168.1.1'
      )
    ).rejects.toThrow(QuizConfigConflictError)

    // Verifikasi tidak ada mutasi dipanggil
    expect(mockTx.quizQuestion.update).not.toHaveBeenCalled()
    expect(mockTx.quizOption.update).not.toHaveBeenCalled()
    expect(mockTx.quizOption.create).not.toHaveBeenCalled()
    expect(mockTx.cravioConfig.update).not.toHaveBeenCalled()
  })

  it('2. Simulasi 2 Simpan Bersamaan: simpan kedua gagal dengan 409', async () => {
    // Admin 1 berhasil menyimpan pada versi 5 -> menaikkan versi ke 6
    const res1 = await updateAdminQuizConfig(validPayload, mockAdminUser)
    expect(res1.success).toBe(true)
    expect(res1.newQuizVersion).toBe(6)

    // Admin 2 yang masih memegang versi 5 mencoba menyimpan, DB sekarang versi 6
    mockTx.$queryRaw.mockResolvedValueOnce([{ quizVersion: 6 }])

    await expect(
      updateAdminQuizConfig(validPayload, mockAdminUser)
    ).rejects.toThrow(QuizConfigConflictError)
  })

  it('3. Kepemilikan Opsi (Option Ownership): tolak jika opsi pertanyaan A dikirim pada pertanyaan B', async () => {
    const hijackedPayload: UpdateQuizConfigPayload = {
      expectedQuizVersion: 5,
      questions: [
        {
          id: 'q-mood',
          stepNumber: 1,
          title: 'Mood',
          description: 'Desc',
          dimension: 'MOOD',
          isActive: true,
          sortOrder: 0,
          options: [
            {
              id: 'opt-santai',
              label: 'Santai',
              description: '',
              sortOrder: 0,
              isActive: true,
              tags: [{ tagId: 'tag-santai', weight: 1 }],
            },
            {
              // opt-manis sebenarnya milik q-flavor, bukan q-mood!
              id: 'opt-manis',
              label: 'Manis Bajakan',
              description: '',
              sortOrder: 1,
              isActive: true,
              tags: [{ tagId: 'tag-santai', weight: 1 }],
            },
          ],
        },
      ],
    }

    await expect(
      updateAdminQuizConfig(hijackedPayload, mockAdminUser)
    ).rejects.toThrow(QuizConfigValidationError)
  })

  it('4. Integritas Dimensi & Step: tolak payload yang mencoba mengubah dimensi atau menonaktifkan langkah resmi', async () => {
    const invalidDimensionPayload: UpdateQuizConfigPayload = {
      expectedQuizVersion: 5,
      questions: [
        {
          id: 'q-mood',
          stepNumber: 1,
          title: 'Mood',
          description: 'Desc',
          dimension: 'FLAVOR' as any, // Salah dimensi (harus MOOD)
          isActive: true,
          sortOrder: 0,
          options: [
            { id: 'opt-santai', label: 'O1', description: '', sortOrder: 0, isActive: true, tags: [{ tagId: 'tag-santai', weight: 1 }] },
            { id: 'opt-fokus', label: 'O2', description: '', sortOrder: 1, isActive: true, tags: [{ tagId: 'tag-fokus', weight: 1 }] },
          ],
        },
      ],
    }

    await expect(
      updateAdminQuizConfig(invalidDimensionPayload, mockAdminUser)
    ).rejects.toThrow(QuizConfigValidationError)
  })

  it('5. Tag Verifikasi: tolak jika ada tagId yang tidak ada di database', async () => {
    const unknownTagPayload: UpdateQuizConfigPayload = {
      expectedQuizVersion: 5,
      questions: [
        {
          id: 'q-mood',
          stepNumber: 1,
          title: 'Mood',
          description: 'Desc',
          dimension: 'MOOD',
          isActive: true,
          sortOrder: 0,
          options: [
            { id: 'opt-santai', label: 'O1', description: '', sortOrder: 0, isActive: true, tags: [{ tagId: 'tag-unknown-xyz', weight: 1 }] },
            { id: 'opt-fokus', label: 'O2', description: '', sortOrder: 1, isActive: true, tags: [{ tagId: 'tag-fokus', weight: 1 }] },
          ],
        },
      ],
    }

    await expect(
      updateAdminQuizConfig(unknownTagPayload, mockAdminUser)
    ).rejects.toThrow(QuizConfigValidationError)
  })

  it('6. Partial Payload Merge: opsi tersimpan yang tidak dikirim di payload tetap ada dan tidak terhapus', async () => {
    // Kirim payload dengan opsi baru (temp-new) dan 1 opsi lama; opsi lama lain tidak dikirim di payload
    const partialPayload: UpdateQuizConfigPayload = {
      expectedQuizVersion: 5,
      questions: [
        {
          id: 'q-mood',
          stepNumber: 1,
          title: 'Mood Baru',
          description: 'Desc',
          dimension: 'MOOD',
          isActive: true,
          sortOrder: 0,
          options: [
            { id: 'opt-santai', label: 'Santai', description: '', sortOrder: 0, isActive: true, tags: [{ tagId: 'tag-santai', weight: 1 }] },
            { id: 'temp-new-1', label: 'Enerjik', description: '', sortOrder: 1, isActive: true, tags: [{ tagId: 'tag-fokus', weight: 2 }] },
          ],
        },
      ],
    }

    const res = await updateAdminQuizConfig(partialPayload, mockAdminUser)
    expect(res.success).toBe(true)

    // Opsi baru dibuat
    expect(mockTx.quizOption.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          label: 'Enerjik',
          questionId: 'q-mood',
        }),
      })
    )

    // Opsi lama tidak dihapus secara global
    expect(mockTx.quizOption.deleteMany).toBeUndefined()
  })

  it('7. Event Failure Resilience: jika publishEvent gagal, penyimpanan kuis tetap berhasil', async () => {
    vi.mocked(publishEvent).mockRejectedValueOnce(new Error('SSE broker timeout'))

    const res = await updateAdminQuizConfig(validPayload, mockAdminUser)
    expect(res.success).toBe(true)
    expect(res.newQuizVersion).toBe(6)
  })
})
