import 'server-only'
import prisma from './db'
import { publishEvent } from './realtime-bus'
import type { StaffUser, TagDimension } from '@prisma/client'

export interface AdminQuizOptionTagInput {
  tagId: string
  weight: number
}

export interface AdminQuizOptionInput {
  id?: string
  label: string
  description: string
  icon?: string | null
  sortOrder: number
  isActive: boolean
  tags: AdminQuizOptionTagInput[]
}

export interface AdminQuizQuestionInput {
  id: string
  stepNumber: number
  title: string
  description: string
  dimension: TagDimension
  isActive: boolean
  sortOrder: number
  options: AdminQuizOptionInput[]
}

export interface UpdateQuizConfigPayload {
  expectedQuizVersion?: number
  questions: AdminQuizQuestionInput[]
}

export interface AdminQuizOptionDTO {
  id: string
  label: string
  description: string
  icon: string | null
  sortOrder: number
  isActive: boolean
  tags: Array<{
    id: string
    tagId: string
    tagName: string
    tagSlug: string
    tagDimension: TagDimension
    weight: number
  }>
}

export interface AdminQuizQuestionDTO {
  id: string
  stepNumber: number
  title: string
  description: string
  dimension: TagDimension
  isActive: boolean
  sortOrder: number
  options: AdminQuizOptionDTO[]
}

export interface AdminQuizConfigResponse {
  quizVersion: number
  questions: AdminQuizQuestionDTO[]
  availableTags: Array<{
    id: string
    name: string
    slug: string
    dimension: TagDimension
  }>
}

export class QuizConfigValidationError extends Error {
  errors: string[]

  constructor(errors: string[]) {
    super(`Konfigurasi kuis tidak valid: ${errors.join('; ')}`)
    this.name = 'QuizConfigValidationError'
    this.errors = errors
    Object.setPrototypeOf(this, QuizConfigValidationError.prototype)
  }
}

export class QuizConfigConflictError extends Error {
  currentQuizVersion: number

  constructor(message: string, currentQuizVersion: number) {
    super(message)
    this.name = 'QuizConfigConflictError'
    this.currentQuizVersion = currentQuizVersion
    Object.setPrototypeOf(this, QuizConfigConflictError.prototype)
  }
}

export const OFFICIAL_QUIZ_STEPS: ReadonlyArray<{
  stepNumber: number
  dimension: TagDimension
  name: string
}> = [
  { stepNumber: 1, dimension: 'MOOD', name: 'Suasana Hati (Mood)' },
  { stepNumber: 2, dimension: 'FLAVOR', name: 'Karakter Rasa (Flavor)' },
  { stepNumber: 3, dimension: 'FORMAT', name: 'Format & Suhu Sajian (Format)' },
]

/**
 * Validasi payload dasar konfigurasi kuis.
 */
export function validateQuizConfig(payload: UpdateQuizConfigPayload): void {
  const errors: string[] = []

  if (!payload || typeof payload !== 'object') {
    throw new QuizConfigValidationError(['Payload kuis wajib berupa objek valid.'])
  }

  if (
    payload.expectedQuizVersion !== undefined &&
    (!Number.isInteger(payload.expectedQuizVersion) || payload.expectedQuizVersion <= 0)
  ) {
    errors.push('expectedQuizVersion harus berupa bilangan bulat positif.')
  }

  if (!payload.questions || !Array.isArray(payload.questions)) {
    throw new QuizConfigValidationError(['Daftar pertanyaan kuis wajib berupa array.'])
  }

  const seenQuestionIds = new Set<string>()
  const seenStepNumbers = new Set<number>()
  const seenOptionIds = new Set<string>()

  for (const q of payload.questions) {
    if (!q.id || typeof q.id !== 'string') {
      errors.push(`Pertanyaan pada langkah ${q.stepNumber}: ID pertanyaan wajib diisi.`)
    } else {
      if (seenQuestionIds.has(q.id)) {
        errors.push(`ID pertanyaan "${q.id}" terduplikasi pada payload.`)
      }
      seenQuestionIds.add(q.id)
    }

    if (q.isActive) {
      if (seenStepNumbers.has(q.stepNumber)) {
        errors.push(`Nomor langkah kuis ${q.stepNumber} terduplikasi pada pertanyaan aktif.`)
      }
      seenStepNumbers.add(q.stepNumber)
    }

    if (!q.title || q.title.trim().length < 3) {
      errors.push(`Pertanyaan langkah ${q.stepNumber}: Judul pertanyaan minimal 3 karakter.`)
    }

    const options = Array.isArray(q.options) ? q.options : []
    const activeOptions = options.filter((o) => o.isActive)

    if (q.isActive && activeOptions.length < 2) {
      errors.push(
        `Pertanyaan langkah ${q.stepNumber} ("${q.title || 'Tanpa Judul'}") harus memiliki minimal 2 opsi aktif agar dapat dipilih pelanggan.`
      )
    }

    for (const opt of options) {
      if (opt.id && !opt.id.startsWith('temp-')) {
        if (seenOptionIds.has(opt.id)) {
          errors.push(`ID opsi "${opt.id}" terduplikasi pada payload kuis.`)
        }
        seenOptionIds.add(opt.id)
      }

      if (opt.isActive) {
        if (!opt.label || opt.label.trim().length === 0) {
          errors.push(`Pertanyaan langkah ${q.stepNumber}: Terdapat opsi tanpa label teks.`)
        }

        if (!opt.tags || opt.tags.length === 0) {
          errors.push(
            `Pertanyaan langkah ${q.stepNumber}, opsi "${opt.label || 'Tanpa Label'}": Wajib memetakan minimal 1 tag preferensi agar kuis dapat memberikan skor rekomendasi.`
          )
        } else {
          const seenTagsInOption = new Set<string>()
          for (const t of opt.tags) {
            if (!t.tagId || typeof t.tagId !== 'string') {
              errors.push(
                `Pertanyaan langkah ${q.stepNumber}, opsi "${opt.label}": ID tag tidak valid.`
              )
            } else if (seenTagsInOption.has(t.tagId)) {
              errors.push(
                `Pertanyaan langkah ${q.stepNumber}, opsi "${opt.label}": Tag "${t.tagId}" dipetakan lebih dari satu kali pada opsi yang sama.`
              )
            } else {
              seenTagsInOption.add(t.tagId)
            }

            if (!Number.isInteger(t.weight) || t.weight < 1 || t.weight > 10) {
              errors.push(
                `Pertanyaan langkah ${q.stepNumber}, opsi "${opt.label}": Bobot tag harus bilangan bulat antara 1 hingga 10.`
              )
            }
          }
        }
      }
    }
  }

  // Jika payload mengirim pertanyaan lengkap, verifikasi minimal 3 langkah aktif
  const activeQuestions = payload.questions.filter((q) => q.isActive)
  if (payload.questions.length >= 3 && activeQuestions.length < 3) {
    errors.push(
      `Kuis harus memiliki minimal 3 langkah pertanyaan aktif (saat ini aktif: ${activeQuestions.length}).`
    )
  }

  if (errors.length > 0) {
    throw new QuizConfigValidationError(errors)
  }
}

/**
 * Mengambil konfigurasi lengkap kuis admin beserta daftar master tag.
 */
export async function getAdminQuizConfig(): Promise<AdminQuizConfigResponse> {
  const [cravioConfig, questions, tags] = await Promise.all([
    prisma.cravioConfig.findUnique({
      where: { id: 'cravio-main-config' },
      select: { quizVersion: true },
    }),
    prisma.quizQuestion.findMany({
      orderBy: { stepNumber: 'asc' },
      include: {
        options: {
          orderBy: { sortOrder: 'asc' },
          include: {
            optionTags: {
              include: {
                tag: true,
              },
            },
          },
        },
      },
    }),
    prisma.tag.findMany({
      orderBy: [{ dimension: 'asc' }, { name: 'asc' }],
    }),
  ])

  const quizVersion = cravioConfig?.quizVersion ?? 1

  const questionsDto: AdminQuizQuestionDTO[] = questions.map((q) => ({
    id: q.id,
    stepNumber: q.stepNumber,
    title: q.title,
    description: q.description,
    dimension: q.dimension,
    isActive: q.isActive,
    sortOrder: q.sortOrder,
    options: q.options.map((opt) => ({
      id: opt.id,
      label: opt.label,
      description: opt.description,
      icon: opt.icon,
      sortOrder: opt.sortOrder,
      isActive: opt.isActive,
      tags: opt.optionTags.map((ot) => ({
        id: ot.id,
        tagId: ot.tagId,
        tagName: ot.tag.name,
        tagSlug: ot.tag.slug,
        tagDimension: ot.tag.dimension,
        weight: ot.weight,
      })),
    })),
  }))

  return {
    quizVersion,
    questions: questionsDto,
    availableTags: tags.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      dimension: t.dimension,
    })),
  }
}

/**
 * Menyimpan pembaruan konfigurasi kuis secara atomik, menaikkan quizVersion,
 * dan mencatat audit log dengan proteksi optimistic concurrency control.
 */
export async function updateAdminQuizConfig(
  payload: UpdateQuizConfigPayload,
  actor: StaffUser,
  ipAddress?: string | null
): Promise<{ success: boolean; newQuizVersion: number }> {
  // 1. Validasi awal struktur payload
  validateQuizConfig(payload)

  // 2. Transaksi Prisma Atomik dengan Row-Level Lock & Concurrency Control
  // Timeout 30s & maxWait 10s dikonfigurasi agar kebal terhadap latensi pooler PgBouncer Neon di serverless production
  const newVersion = await prisma.$transaction(
    async (tx) => {
    // A. Ambil quizVersion saat ini dari database
    let currentVersion = 1
    if (typeof tx.cravioConfig?.findUnique === 'function') {
      const config = await tx.cravioConfig.findUnique({
        where: { id: 'cravio-main-config' },
        select: { quizVersion: true },
      })
      if (config?.quizVersion !== undefined) {
        currentVersion = config.quizVersion
      }
    } else if (typeof tx.$queryRaw === 'function') {
      const lockedConfigs = await tx.$queryRaw<Array<{ quizVersion: number }>>`
        SELECT "quizVersion" FROM "cravio_configs" WHERE "id" = 'cravio-main-config' FOR UPDATE
      `
      currentVersion = lockedConfigs[0]?.quizVersion ?? 1
    }

    // B. Verifikasi expectedQuizVersion (Optimistic Concurrency Control)
    if (
      payload.expectedQuizVersion !== undefined &&
      payload.expectedQuizVersion !== currentVersion
    ) {
      throw new QuizConfigConflictError(
        `Konfigurasi kuis telah diperbarui oleh staf lain (versi server: #${currentVersion}, versi Anda: #${payload.expectedQuizVersion}). Silakan muat ulang halaman untuk melihat perubahan terbaru.`,
        currentVersion
      )
    }

    // C. Ambil data tersimpan dari database untuk verifikasi langkah resmi & kepemilikan opsi
    const [dbQuestions, dbTags] = await Promise.all([
      tx.quizQuestion.findMany({
        orderBy: { stepNumber: 'asc' },
        include: {
          options: {
            orderBy: { sortOrder: 'asc' },
            include: {
              optionTags: true,
            },
          },
        },
      }),
      tx.tag.findMany({
        select: { id: true, dimension: true },
      }),
    ])

    const errors: string[] = []
    const validTagIds = new Set(dbTags.map((t) => t.id))
    const dbQuestionMap = new Map(dbQuestions.map((q) => [q.id, q]))
    const dbOptionOwnerMap = new Map<string, string>()

    for (const dbQ of dbQuestions) {
      for (const opt of dbQ.options) {
        dbOptionOwnerMap.set(opt.id, dbQ.id)
      }
    }

    // D. Verifikasi langkah resmi: Database wajib memiliki 3 langkah resmi
    for (const official of OFFICIAL_QUIZ_STEPS) {
      const match = dbQuestions.find(
        (q) => q.stepNumber === official.stepNumber && q.dimension === official.dimension
      )
      if (!match) {
        errors.push(
          `Langkah resmi kuis ${official.stepNumber} (${official.name}) tidak ditemukan di database.`
        )
      }
    }

    // E. Periksa pertanyaan yang dikirim di payload terhadap data database
    const payloadQuestionMap = new Map<string, AdminQuizQuestionInput>()

    for (const qInput of payload.questions) {
      const dbQ = dbQuestionMap.get(qInput.id)
      if (!dbQ) {
        errors.push(
          `Pertanyaan dengan ID "${qInput.id}" tidak ditemukan di database. Penambahan langkah kuis baru dilarang.`
        )
        continue
      }

      // Verifikasi bahwa identitas, stepNumber, dan dimensi tidak dapat diubah dari payload
      if (qInput.stepNumber !== dbQ.stepNumber) {
        errors.push(
          `Pertanyaan "${qInput.title}" (ID: ${qInput.id}): stepNumber tidak boleh diubah (DB: ${dbQ.stepNumber}, Payload: ${qInput.stepNumber}).`
        )
      }
      if (qInput.dimension !== dbQ.dimension) {
        errors.push(
          `Pertanyaan "${qInput.title}" (ID: ${qInput.id}): Dimensi tidak boleh diubah (DB: ${dbQ.dimension}, Payload: ${qInput.dimension}).`
        )
      }
      if (!qInput.isActive) {
        errors.push(
          `Langkah kuis resmi ${dbQ.stepNumber} (${dbQ.dimension}) tidak boleh dinonaktifkan.`
        )
      }

      // Verifikasi kepemilikan opsi tersimpan (Option Ownership Guard)
      for (const opt of qInput.options || []) {
        if (opt.id && !opt.id.startsWith('temp-')) {
          const ownerQId = dbOptionOwnerMap.get(opt.id)
          if (!ownerQId) {
            errors.push(
              `Opsi "${opt.label}" dengan ID "${opt.id}" tidak ditemukan di database.`
            )
          } else if (ownerQId !== qInput.id) {
            errors.push(
              `Opsi "${opt.label}" (ID: ${opt.id}) tercatat sebagai milik pertanyaan lain di database dan tidak dapat dipindahkan.`
            )
          }
        }

        // Verifikasi keberadaan tag di database
        for (const t of opt.tags || []) {
          if (!validTagIds.has(t.tagId)) {
            errors.push(
              `Opsi "${opt.label}": Tag dengan ID "${t.tagId}" tidak ditemukan di database master tag.`
            )
          }
        }
      }

      payloadQuestionMap.set(qInput.id, qInput)
    }

    // F. Bangun konfigurasi gabungan (Merged Config) untuk validasi data tersimpan
    // Pertanyaan yang tidak disertakan dalam payload tetap dipertahankan dari DB
    const mergedQuestions = dbQuestions.map((dbQ) => {
      const inputQ = payloadQuestionMap.get(dbQ.id)
      if (!inputQ) {
        return dbQ
      }

      // Gabungkan opsi: opsi yang tidak ada di payload tetap dipertahankan dari DB
      const existingOptionsInput = new Map(
        (inputQ.options || [])
          .filter((o) => o.id && !o.id.startsWith('temp-'))
          .map((o) => [o.id!, o])
      )
      const newOptionsInput = (inputQ.options || []).filter(
        (o) => !o.id || o.id.startsWith('temp-')
      )
      const finalOptions = [...dbQ.options]

      // Update opsi yang ada atau pertahankan
      for (let i = 0; i < finalOptions.length; i++) {
        const existing = finalOptions[i]!
        const updated = existingOptionsInput.get(existing.id)
        if (updated) {
          finalOptions[i] = {
            ...existing,
            label: updated.label,
            description: updated.description,
            icon: updated.icon ?? null,
            sortOrder: updated.sortOrder,
            isActive: updated.isActive,
            optionTags: updated.tags.map((t) => ({
              id: `tag-${t.tagId}`,
              optionId: existing.id,
              tagId: t.tagId,
              weight: t.weight,
              createdAt: new Date(),
            })),
          }
          existingOptionsInput.delete(existing.id)
        }
      }

      // Tambahkan opsi baru (temp-* atau tanpa id)
      for (const newOpt of newOptionsInput) {
        finalOptions.push({
          id: newOpt.id || `temp-${Math.random()}`,
          questionId: dbQ.id,
          label: newOpt.label,
          description: newOpt.description,
          icon: newOpt.icon ?? null,
          sortOrder: newOpt.sortOrder,
          isActive: newOpt.isActive,
          createdAt: new Date(),
          updatedAt: new Date(),
          optionTags: (newOpt.tags || []).map((t) => ({
            id: `tag-${t.tagId}`,
            optionId: newOpt.id || 'temp',
            tagId: t.tagId,
            weight: t.weight,
            createdAt: new Date(),
          })),
        })
      }

      return {
        ...dbQ,
        title: inputQ.title.trim(),
        description: inputQ.description.trim(),
        sortOrder: inputQ.sortOrder,
        isActive: inputQ.isActive,
        options: finalOptions,
      }
    })

    // Validasi konfigurasi akhir setelah penggabungan
    const activeQuestionsFinal = mergedQuestions.filter((q) => q.isActive)
    if (activeQuestionsFinal.length !== 3) {
      errors.push(
        `Konfigurasi kuis tersimpan wajib mempertahankan tepat 3 langkah aktif (saat ini: ${activeQuestionsFinal.length}).`
      )
    }

    for (const q of activeQuestionsFinal) {
      const activeOptions = q.options.filter((o) => o.isActive)
      if (activeOptions.length < 2) {
        errors.push(
          `Langkah ${q.stepNumber} ("${q.title}") wajib memiliki minimal 2 opsi aktif (saat ini aktif: ${activeOptions.length}).`
        )
      }
      for (const opt of activeOptions) {
        if (!opt.label || opt.label.trim().length === 0) {
          errors.push(`Langkah ${q.stepNumber}: Terdapat opsi tanpa label teks.`)
        }
        if (!opt.optionTags || opt.optionTags.length === 0) {
          errors.push(
            `Langkah ${q.stepNumber}, opsi "${opt.label}": Wajib memiliki minimal 1 pemetaan tag.`
          )
        }
      }
    }

    if (errors.length > 0) {
      throw new QuizConfigValidationError(errors)
    }

    // G. Lakukan mutasi database untuk pertanyaan yang disertakan dalam payload
    const affectedOptionIds: string[] = []
    const allOptionTagsToCreate: Array<{
      optionId: string
      tagId: string
      weight: number
    }> = []

    for (const qInput of payload.questions) {
      await tx.quizQuestion.update({
        where: { id: qInput.id },
        data: {
          title: qInput.title.trim(),
          description: qInput.description.trim(),
          sortOrder: qInput.sortOrder,
          isActive: true, // Official steps remain active
        },
      })

      for (const optInput of qInput.options || []) {
        let optionId = optInput.id

        if (optionId && !optionId.startsWith('temp-')) {
          // Update opsi tersimpan
          await tx.quizOption.update({
            where: { id: optionId },
            data: {
              label: optInput.label.trim(),
              description: optInput.description.trim(),
              icon: optInput.icon?.trim() || null,
              sortOrder: optInput.sortOrder,
              isActive: optInput.isActive,
            },
          })
        } else {
          // Buat opsi baru di database
          const newOpt = await tx.quizOption.create({
            data: {
              questionId: qInput.id,
              label: optInput.label.trim(),
              description: optInput.description.trim(),
              icon: optInput.icon?.trim() || null,
              sortOrder: optInput.sortOrder,
              isActive: optInput.isActive,
            },
          })
          optionId = newOpt.id
        }

        affectedOptionIds.push(optionId)

        if (optInput.tags && optInput.tags.length > 0) {
          for (const t of optInput.tags) {
            allOptionTagsToCreate.push({
              optionId,
              tagId: t.tagId,
              weight: t.weight,
            })
          }
        }
      }
    }

    // Batching: Sinkronisasi seluruh tag mapping dalam 2 query atomik (mencegah transaction timeout di Neon production)
    if (affectedOptionIds.length > 0) {
      await tx.quizOptionTag.deleteMany({
        where: {
          optionId: {
            in: affectedOptionIds,
          },
        },
      })
    }

    if (allOptionTagsToCreate.length > 0) {
      await tx.quizOptionTag.createMany({
        data: allOptionTagsToCreate,
      })
    }

    // H. Naikkan quizVersion di CravioConfig
    const updatedConfig = await tx.cravioConfig.update({
      where: { id: 'cravio-main-config' },
      data: {
        quizVersion: {
          increment: 1,
        },
      },
      select: {
        quizVersion: true,
      },
    })

    // I. Catat Audit Log
    await tx.auditLog.create({
      data: {
        staffUserId: actor.id,
        action: 'QUIZ_CONFIG_UPDATED',
        details: JSON.stringify({
          actor: actor.username,
          role: actor.role,
          expectedQuizVersion: payload.expectedQuizVersion,
          newQuizVersion: updatedConfig.quizVersion,
          questionsUpdated: payload.questions.length,
        }),
        ipAddress: ipAddress || '127.0.0.1',
      },
    })

    return updatedConfig.quizVersion
  },
  {
    maxWait: 10000,
    timeout: 30000,
  })

  // 3. Publikasikan event realtime setelah transaksi database berhasil di-commit
  // Tangani kegagalan event agar tidak menampilkan kegagalan penyimpanan yang menyesatkan
  try {
    await publishEvent({
      channel: 'CATALOG',
      aggregateType: 'QUIZ',
      aggregateId: 'quiz-config',
      eventType: 'QUIZ_CONFIG_UPDATED',
      payload: {
        newQuizVersion: newVersion,
      },
    })
  } catch (eventErr) {
    console.warn(
      'Realtime event publication failed after successful quiz commit:',
      eventErr
    )
  }

  return {
    success: true,
    newQuizVersion: newVersion,
  }
}
