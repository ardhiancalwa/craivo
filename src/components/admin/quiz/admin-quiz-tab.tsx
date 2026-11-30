'use client'

import * as React from 'react'
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Tag as TagIcon,
  X,
  Undo2,
  ListChecks,
  Info,
} from 'lucide-react'
import type {
  AdminQuizConfigResponse,
  AdminQuizQuestionDTO,
  AdminQuizOptionDTO,
} from '@/lib/server/quiz-config-service'
import type { TagDimension } from '@prisma/client'
import { TagCombobox } from './tag-combobox'
import { EmojiPickerPopover } from './emoji-picker-popover'
import { cn } from '@/lib/utils'

interface AdminQuizTabProps {
  showToast?: (message: string, type?: 'success' | 'error' | 'info') => void
}

const DIMENSION_DISPLAY: Record<TagDimension, { name: string; description: string }> = {
  MOOD: {
    name: 'Suasana',
    description: 'Preferensi suasana hati & momen santai atau fokus tamu',
  },
  FLAVOR: {
    name: 'Karakter Rasa',
    description: 'Profil rasa kopi/minuman (manis, pahit, asam segar, creamy)',
  },
  FORMAT: {
    name: 'Format & Suhu',
    description: 'Suhu penyajian (dingin beres atau hangat) & tipe sajian',
  },
}

export function AdminQuizTab({ showToast }: AdminQuizTabProps) {
  const [questions, setQuestions] = React.useState<AdminQuizQuestionDTO[]>([])
  const [availableTags, setAvailableTags] = React.useState<AdminQuizConfigResponse['availableTags']>([])
  const [quizVersion, setQuizVersion] = React.useState<number>(1)

  const [initialSnapshot, setInitialSnapshot] = React.useState<string>('')
  const [isLoading, setIsLoading] = React.useState(true)
  const [isSaving, setIsSaving] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [validationErrors, setValidationErrors] = React.useState<string[]>([])
  const [conflictMessage, setConflictMessage] = React.useState<string | null>(null)
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null)

  // Serialisasi data saat ini untuk deteksi dirty state
  const currentSnapshot = React.useMemo(() => {
    return JSON.stringify(questions)
  }, [questions])

  const isDirty = React.useMemo(() => {
    if (!initialSnapshot) return false
    return currentSnapshot !== initialSnapshot
  }, [currentSnapshot, initialSnapshot])

  // Muat konfigurasi kuis dari server
  const loadQuizConfig = React.useCallback(async () => {
    setIsLoading(true)
    setLoadError(null)
    setValidationErrors([])
    setConflictMessage(null)
    try {
      const res = await fetch('/api/staff/admin/quiz', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json.message || 'Gagal memuat konfigurasi kuis.')
      }

      const qList: AdminQuizQuestionDTO[] = json.data.questions || []
      const tagsList: AdminQuizConfigResponse['availableTags'] = json.data.availableTags || []
      const version: number = json.data.quizVersion || 1

      setQuestions(qList)
      setAvailableTags(tagsList)
      setQuizVersion(version)
      setInitialSnapshot(JSON.stringify(qList))
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat kuis.'
      setLoadError(msg)
    } finally {
      setIsLoading(false)
    }
  }, [])

  React.useEffect(() => {
    loadQuizConfig()
  }, [loadQuizConfig])

  // Batalkan seluruh perubahan lokal dan kembalikan ke snapshot awal
  const handleCancelChanges = () => {
    if (!initialSnapshot) return
    try {
      const restored = JSON.parse(initialSnapshot) as AdminQuizQuestionDTO[]
      setQuestions(restored)
      setValidationErrors([])
      setConflictMessage(null)
      if (showToast) {
        showToast('Perubahan lokal berhasil dibatalkan.', 'info')
      }
    } catch {
      loadQuizConfig()
    }
  }

  // Simpan perubahan ke server
  const handleSaveConfig = async () => {
    if (!isDirty || isSaving) return
    setIsSaving(true)
    setValidationErrors([])
    setConflictMessage(null)
    setSuccessMessage(null)

    try {
      const payload = {
        expectedQuizVersion: quizVersion,
        questions: questions.map((q) => ({
          id: q.id,
          stepNumber: q.stepNumber,
          title: q.title,
          description: q.description,
          dimension: q.dimension,
          isActive: q.isActive,
          sortOrder: q.sortOrder,
          options: q.options.map((opt) => ({
            id: opt.id.startsWith('temp-') ? undefined : opt.id,
            label: opt.label,
            description: opt.description,
            icon: opt.icon,
            sortOrder: opt.sortOrder,
            isActive: opt.isActive,
            tags: opt.tags.map((t) => ({
              tagId: t.tagId,
              weight: t.weight,
            })),
          })),
        })),
      }

      const res = await fetch('/api/staff/admin/quiz', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const json = await res.json()

      if (res.status === 409) {
        setConflictMessage(
          json.message ||
            'Konfigurasi kuis telah diperbarui oleh staf lain. Silakan muat ulang untuk melihat versi terbaru.'
        )
        if (showToast) {
          showToast('Konflik versi: konfigurasi kuis telah diubah staf lain.', 'error')
        }
        return
      }

      if (!res.ok) {
        if (json.details && Array.isArray(json.details)) {
          setValidationErrors(json.details)
        } else if (json.details && typeof json.details === 'object') {
          const fieldErrors = Object.values(json.details.fieldErrors || {}).flat() as string[]
          const formErrors = (json.details.formErrors || []) as string[]
          const allErrors = [...formErrors, ...fieldErrors]
          setValidationErrors(allErrors.length > 0 ? allErrors : [json.message || 'Validasi gagal.'])
        } else if (json.message) {
          setValidationErrors([json.message])
        } else {
          setValidationErrors(['Gagal menyimpan konfigurasi kuis. Periksa kembali form.'])
        }
        if (showToast) {
          showToast(json.message || 'Validasi gagal: periksa isian form kuis.', 'error')
        }
        return
      }

      const newVersion = json.data?.newQuizVersion ?? quizVersion + 1
      const msg = `Konfigurasi kuis berhasil disimpan! Versi aktif saat ini: #${newVersion}.`
      setSuccessMessage(msg)
      if (showToast) {
        showToast(msg, 'success')
      }

      // Reload konfigurasi terbaru untuk memperbarui ID opsi dan snapshot
      await loadQuizConfig()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Terjadi kendala saat menyimpan kuis.'
      setValidationErrors([msg])
      if (showToast) {
        showToast(msg, 'error')
      }
    } finally {
      setIsSaving(false)
    }
  }

  // Helper update pertanyaan
  const updateQuestion = (qIdx: number, updates: Partial<AdminQuizQuestionDTO>) => {
    setQuestions((prev) => {
      const next = [...prev]
      const current = next[qIdx]
      if (!current) return prev
      next[qIdx] = { ...current, ...updates }
      return next
    })
  }

  // Tambah opsi baru pada suatu langkah kuis
  const handleAddOption = (qIdx: number) => {
    setQuestions((prev) => {
      const next = [...prev]
      const q = next[qIdx]
      if (!q) return prev

      const tempId = `temp-${Date.now()}-${Math.floor(Math.random() * 1000)}`
      const nextSortOrder = q.options.length > 0 ? Math.max(...q.options.map((o) => o.sortOrder)) + 1 : 0

      // Cari tag default yang cocok dengan dimensi langkah jika tersedia
      const defaultTag = availableTags.find((t) => t.dimension === q.dimension) || availableTags[0]
      const defaultTags = defaultTag
        ? [
            {
              id: `tag-${defaultTag.id}`,
              tagId: defaultTag.id,
              tagName: defaultTag.name,
              tagSlug: defaultTag.slug,
              tagDimension: defaultTag.dimension,
              weight: q.dimension === 'FLAVOR' ? 3 : q.dimension === 'FORMAT' ? 2 : 1,
            },
          ]
        : []

      const newOption: AdminQuizOptionDTO = {
        id: tempId,
        label: '',
        description: '',
        icon: '☕',
        sortOrder: nextSortOrder,
        isActive: true,
        tags: defaultTags,
      }

      next[qIdx] = {
        ...q,
        options: [...q.options, newOption],
      }
      return next
    })
  }

  // Hapus opsi baru (hanya untuk opsi temp yang belum disimpan di database)
  const handleDeleteNewOption = (qIdx: number, optIdx: number) => {
    setQuestions((prev) => {
      const next = [...prev]
      const q = next[qIdx]
      if (!q) return prev
      const opt = q.options[optIdx]
      if (!opt || !opt.id.startsWith('temp-')) return prev

      const filtered = q.options.filter((_, idx) => idx !== optIdx)
      next[qIdx] = { ...q, options: filtered }
      return next
    })
  }

  // Toggle aktif/nonaktif opsi tersimpan (soft toggle)
  const handleToggleOptionActive = (qIdx: number, optIdx: number, active: boolean) => {
    setQuestions((prev) => {
      const next = [...prev]
      const q = next[qIdx]
      if (!q || !q.options[optIdx]) return prev

      const updatedOptions = [...q.options]
      const targetOpt = updatedOptions[optIdx]
      if (targetOpt) {
        updatedOptions[optIdx] = { ...targetOpt, isActive: active }
      }
      next[qIdx] = { ...q, options: updatedOptions }
      return next
    })
  }

  // Ubah urutan opsi (Naik / Turun)
  const handleMoveOption = (qIdx: number, optIdx: number, direction: 'up' | 'down') => {
    setQuestions((prev) => {
      const next = [...prev]
      const q = next[qIdx]
      if (!q) return prev

      const targetIdx = direction === 'up' ? optIdx - 1 : optIdx + 1
      if (targetIdx < 0 || targetIdx >= q.options.length) return prev

      const updatedOptions = [...q.options]
      const itemToMove = updatedOptions[optIdx]
      const itemToSwap = updatedOptions[targetIdx]
      if (!itemToMove || !itemToSwap) return prev

      // Swap posisi
      updatedOptions[optIdx] = itemToSwap
      updatedOptions[targetIdx] = itemToMove

      // Perbarui sortOrder berurutan
      updatedOptions.forEach((opt, idx) => {
        opt.sortOrder = idx
      })

      next[qIdx] = { ...q, options: updatedOptions }
      return next
    })
  }

  // Update field opsi
  const updateOption = (qIdx: number, optIdx: number, updates: Partial<AdminQuizOptionDTO>) => {
    setQuestions((prev) => {
      const next = [...prev]
      const q = next[qIdx]
      if (!q || !q.options[optIdx]) return prev

      const updatedOptions = [...q.options]
      const targetOpt = updatedOptions[optIdx]
      if (targetOpt) {
        updatedOptions[optIdx] = { ...targetOpt, ...updates }
      }
      next[qIdx] = { ...q, options: updatedOptions }
      return next
    })
  }

  // Tambah pemetaan tag ke suatu opsi
  const handleAddTagToOption = (qIdx: number, optIdx: number, tagId: string) => {
    if (!tagId) return
    const masterTag = availableTags.find((t) => t.id === tagId)
    if (!masterTag) return

    setQuestions((prev) => {
      const next = [...prev]
      const q = next[qIdx]
      if (!q || !q.options[optIdx]) return prev

      const opt = q.options[optIdx]
      if (!opt) return prev
      // Cegah duplikasi tag pada opsi yang sama
      if (opt.tags.some((t) => t.tagId === tagId)) return prev

      const defaultWeight =
        masterTag.dimension === 'FLAVOR' ? 3 : masterTag.dimension === 'FORMAT' ? 2 : 1

      const updatedTags = [
        ...opt.tags,
        {
          id: `tag-${tagId}-${Date.now()}`,
          tagId: masterTag.id,
          tagName: masterTag.name,
          tagSlug: masterTag.slug,
          tagDimension: masterTag.dimension,
          weight: defaultWeight,
        },
      ]

      const updatedOptions = [...q.options]
      updatedOptions[optIdx] = { ...opt, tags: updatedTags }
      next[qIdx] = { ...q, options: updatedOptions }
      return next
    })
  }

  // Hapus tag dari opsi
  const handleRemoveTagFromOption = (qIdx: number, optIdx: number, tagId: string) => {
    setQuestions((prev) => {
      const next = [...prev]
      const q = next[qIdx]
      if (!q || !q.options[optIdx]) return prev

      const opt = q.options[optIdx]
      if (!opt) return prev
      const filteredTags = opt.tags.filter((t) => t.tagId !== tagId)

      const updatedOptions = [...q.options]
      updatedOptions[optIdx] = { ...opt, tags: filteredTags }
      next[qIdx] = { ...q, options: updatedOptions }
      return next
    })
  }

  // Update bobot tag (integer 1-10)
  const handleUpdateTagWeight = (qIdx: number, optIdx: number, tagId: string, weight: number) => {
    const clampedWeight = Math.max(1, Math.min(10, Math.floor(weight)))
    setQuestions((prev) => {
      const next = [...prev]
      const q = next[qIdx]
      if (!q || !q.options[optIdx]) return prev

      const opt = q.options[optIdx]
      if (!opt) return prev
      const updatedTags = opt.tags.map((t) => (t.tagId === tagId ? { ...t, weight: clampedWeight } : t))

      const updatedOptions = [...q.options]
      updatedOptions[optIdx] = { ...opt, tags: updatedTags }
      next[qIdx] = { ...q, options: updatedOptions }
      return next
    })
  }

  // Tampilan Loading Skeleton
  if (isLoading) {
    return (
      <div className="bg-surface-lowest p-6 rounded-2xl border border-outline-variant space-y-6 shadow-xs animate-pulse">
        <div className="flex items-center justify-between pb-4 border-b border-outline-variant">
          <div className="space-y-2">
            <div className="h-6 w-52 bg-surface-container rounded-lg" />
            <div className="h-4 w-80 bg-surface-container rounded-lg" />
          </div>
          <div className="h-10 w-44 bg-surface-container rounded-xl" />
        </div>
        <div className="space-y-4">
          <div className="h-44 bg-surface rounded-2xl border border-outline-variant/60" />
          <div className="h-44 bg-surface rounded-2xl border border-outline-variant/60" />
          <div className="h-44 bg-surface rounded-2xl border border-outline-variant/60" />
        </div>
      </div>
    )
  }

  // Tampilan Gagal Memuat
  if (loadError) {
    return (
      <div className="bg-surface-lowest p-8 rounded-2xl border border-status-error/30 space-y-4 shadow-xs text-center max-w-lg mx-auto my-8">
        <div className="w-12 h-12 rounded-full bg-status-error/10 text-status-error flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h3 className="font-sans font-bold text-base text-on-surface">Gagal Memuat Konfigurasi Kuis</h3>
        <p className="text-xs text-on-surface-variant leading-relaxed">{loadError}</p>
        <button
          onClick={loadQuizConfig}
          className="touch-target inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-xl text-xs font-semibold hover:bg-primary-container transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          Coba Lagi
        </button>
      </div>
    )
  }

  return (
    <div className="bg-surface-lowest p-4 sm:p-6 rounded-2xl border border-outline-variant space-y-6 shadow-xs font-sans">
      {/* ========================================================================= */}
      {/* HEADER SECTION & ACTION BUTTONS                                           */}
      {/* ========================================================================= */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-outline-variant pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-sans font-bold text-lg sm:text-xl text-on-surface tracking-tight">
              Manajemen Kuis Preferensi
            </h2>
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono font-semibold bg-surface-container text-on-surface-variant border border-outline-variant">
              v{quizVersion}
            </span>
            {isDirty && (
              <span className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                Perubahan belum disimpan
              </span>
            )}
          </div>
          <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed max-w-2xl">
            Atur 3 langkah kurasi rasa (Suasana, Karakter Rasa, Format & Suhu). Pemetaan tag dan bobot
            dihitung secara deterministik oleh mesin rekomendasi tanpa model AI pihak ketiga.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 shrink-0">
          {isDirty && (
            <button
              type="button"
              onClick={handleCancelChanges}
              disabled={isSaving}
              className="touch-target px-3.5 py-2 rounded-xl border border-outline-variant text-on-surface font-semibold text-xs hover:bg-surface-container transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Batal
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveConfig}
            disabled={!isDirty || isSaving}
            className={cn(
              'touch-target px-4 sm:px-5 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 shadow-xs',
              isDirty && !isSaving
                ? 'bg-primary text-white hover:bg-primary-container cursor-pointer active:scale-95'
                : 'bg-surface-container text-on-surface-variant/40 border border-outline-variant/60 cursor-not-allowed'
            )}
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Menyimpan...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Simpan Konfigurasi
              </>
            )}
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* BANNERS: CONFLICT, VALIDATION ERRORS, SUCCESS                             */}
      {/* ========================================================================= */}
      {conflictMessage && (
        <div className="p-4 rounded-xl bg-status-error/5 border border-status-error/30 text-on-surface space-y-2">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 text-status-error shrink-0" />
            <div className="flex-1 text-xs">
              <span className="font-bold text-status-error">Konflik Versi Terdeteksi:</span>{' '}
              {conflictMessage}
            </div>
          </div>
          <div className="text-right">
            <button
              type="button"
              onClick={loadQuizConfig}
              className="touch-target px-3 py-1.5 bg-status-error text-white rounded-lg text-xs font-semibold hover:bg-status-error/90 transition-colors inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Muat Ulang Versi Terbaru
            </button>
          </div>
        </div>
      )}

      {validationErrors.length > 0 && (
        <div className="p-4 rounded-xl bg-status-error/5 border border-status-error/30 text-on-surface space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-status-error">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Terdapat kendala validasi konfigurasi:</span>
          </div>
          <ul className="list-disc list-inside text-xs space-y-0.5 pl-2 text-on-surface-variant">
            {validationErrors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {successMessage && (
        <div className="p-3.5 rounded-xl bg-status-paid/10 border border-status-paid/30 text-on-surface flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-status-paid">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="font-semibold text-on-surface">{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            className="text-on-surface-variant hover:text-on-surface p-1"
            aria-label="Tutup notifikasi berhasil"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3 OFFICIAL QUESTIONS LIST                                                 */}
      {/* ========================================================================= */}
      <div className="space-y-6">
        {questions.map((q, qIdx) => {
          const dimInfo = DIMENSION_DISPLAY[q.dimension]
          const activeOptionsCount = q.options.filter((o) => o.isActive).length

          return (
            <div
              key={q.id}
              className="p-4 sm:p-5 rounded-2xl border border-outline-variant bg-surface space-y-4 shadow-xs"
            >
              {/* Question Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-outline-variant/70 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 rounded-md bg-surface-lowest border border-outline-variant text-on-surface text-xs font-bold font-mono flex items-center justify-center shrink-0">
                    {q.stepNumber}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-on-surface">
                        Langkah {q.stepNumber}: {dimInfo?.name || q.dimension}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-medium">
                        {q.dimension}
                      </span>
                    </div>
                    {dimInfo && (
                      <p className="text-[11px] text-on-surface-variant/80 mt-0.5">
                        {dimInfo.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={cn(
                      'font-medium',
                      activeOptionsCount < 2 ? 'text-status-error font-bold' : 'text-on-surface-variant'
                    )}
                  >
                    {activeOptionsCount} opsi aktif (min. 2)
                  </span>
                </div>
              </div>

              {/* Title & Description Form */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor={`q-title-${q.id}`}
                    className="block text-xs font-semibold text-on-surface mb-1.5"
                  >
                    Judul Pertanyaan: <span className="text-status-error">*</span>
                  </label>
                  <input
                    id={`q-title-${q.id}`}
                    type="text"
                    value={q.title}
                    onChange={(e) => updateQuestion(qIdx, { title: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-outline-variant text-xs bg-surface-lowest text-on-surface font-semibold placeholder:text-on-surface-variant/50 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                    placeholder="Contoh: Bagaimana suasana Anda saat ini?"
                  />
                  {q.title.trim().length < 3 && (
                    <p className="text-[11px] text-status-error mt-1">Judul minimal 3 karakter.</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`q-desc-${q.id}`}
                    className="block text-xs font-semibold text-on-surface mb-1.5"
                  >
                    Deskripsi Tambahan:
                  </label>
                  <input
                    id={`q-desc-${q.id}`}
                    type="text"
                    value={q.description}
                    onChange={(e) => updateQuestion(qIdx, { description: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-outline-variant text-xs bg-surface-lowest text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                    placeholder="Deskripsi penjelasan bagi pelanggan..."
                  />
                </div>
              </div>

              {/* =================================================================== */}
              {/* OPTIONS LIST FOR THIS QUESTION                                      */}
              {/* =================================================================== */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
                    <ListChecks className="w-4 h-4 text-primary" />
                    Pilihan Opsi Jawaban ({q.options.length})
                  </h4>

                  <button
                    type="button"
                    onClick={() => handleAddOption(qIdx)}
                    className="touch-target px-3 py-1.5 rounded-xl bg-surface-lowest hover:bg-surface-container text-on-surface font-semibold text-xs border border-outline-variant transition-colors flex items-center gap-1.5 active:scale-95 shadow-2xs"
                  >
                    <Plus className="w-3.5 h-3.5 text-primary" />
                    Tambah Opsi
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  {q.options.map((opt, optIdx) => {
                    const isNewOption = opt.id.startsWith('temp-')
                    const canMoveUp = optIdx > 0
                    const canMoveDown = optIdx < q.options.length - 1

                    return (
                      <div
                        key={opt.id}
                        className={cn(
                          'p-3.5 rounded-xl border transition-all space-y-3',
                          // High-contrast without full-card opacity slop
                          opt.isActive
                            ? 'bg-surface-lowest border-outline-variant shadow-2xs'
                            : 'bg-surface-container/30 border-dashed border-outline-variant'
                        )}
                      >
                        {/* Option Top Bar: Icon, Label, Order Controls, Active Toggle / Delete */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          {/* Icon & Label Input */}
                          <div className="flex items-center gap-2.5 flex-1 min-w-0">
                            {/* Accessible Emoji Picker Popover */}
                            <EmojiPickerPopover
                              value={opt.icon || '☕'}
                              onChange={(newEmoji) => updateOption(qIdx, optIdx, { icon: newEmoji })}
                              label={`Ikon opsi ${opt.label || 'baru'}`}
                            />

                            {/* Label Input */}
                            <div className="flex-1 min-w-0">
                              <label htmlFor={`opt-label-${opt.id}`} className="sr-only">
                                Label Opsi
                              </label>
                              <input
                                id={`opt-label-${opt.id}`}
                                type="text"
                                value={opt.label}
                                onChange={(e) => updateOption(qIdx, optIdx, { label: e.target.value })}
                                placeholder="Label opsi (contoh: Santai)..."
                                className="w-full h-9 px-3 text-xs font-semibold text-on-surface bg-surface-lowest border border-outline-variant rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                              />
                            </div>
                          </div>

                          {/* Controls: Reorder, Active Toggle, Delete New */}
                          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                            {/* Reorder Buttons */}
                            <div className="flex items-center rounded-lg border border-outline-variant bg-surface-lowest p-0.5">
                              <button
                                type="button"
                                onClick={() => handleMoveOption(qIdx, optIdx, 'up')}
                                disabled={!canMoveUp}
                                title="Pindahkan ke atas"
                                aria-label={`Pindahkan opsi ${opt.label || 'ini'} ke atas`}
                                className="p-1.5 rounded-md text-on-surface hover:bg-surface-container disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveOption(qIdx, optIdx, 'down')}
                                disabled={!canMoveDown}
                                title="Pindahkan ke bawah"
                                aria-label={`Pindahkan opsi ${opt.label || 'ini'} ke bawah`}
                                className="p-1.5 rounded-md text-on-surface hover:bg-surface-container disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Active Toggle Switch / Button */}
                            <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface-lowest hover:bg-surface-container transition-colors select-none">
                              <input
                                type="checkbox"
                                checked={opt.isActive}
                                onChange={(e) =>
                                  handleToggleOptionActive(qIdx, optIdx, e.target.checked)
                                }
                                aria-label={`Status aktif opsi ${opt.label || 'ini'}`}
                                className="rounded border-outline-variant text-primary focus:ring-primary h-3.5 w-3.5"
                              />
                              <span
                                className={cn(
                                  'text-xs font-semibold',
                                  opt.isActive ? 'text-on-surface' : 'text-on-surface-variant'
                                )}
                              >
                                {opt.isActive ? 'Aktif' : 'Nonaktif'}
                              </span>
                            </label>

                            {/* Delete Button (Only for unsaved new options) */}
                            {isNewOption && (
                              <button
                                type="button"
                                onClick={() => handleDeleteNewOption(qIdx, optIdx)}
                                title="Hapus opsi baru yang belum disimpan"
                                aria-label={`Hapus opsi baru ${opt.label || ''}`}
                                className="p-1.5 text-status-error hover:bg-status-error/10 rounded-lg transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Description Input */}
                        <div>
                          <label htmlFor={`opt-desc-${opt.id}`} className="sr-only">
                            Deskripsi Opsi
                          </label>
                          <input
                            id={`opt-desc-${opt.id}`}
                            type="text"
                            value={opt.description}
                            onChange={(e) => updateOption(qIdx, optIdx, { description: e.target.value })}
                            placeholder="Deskripsi penjelasan opsi bagi pelanggan..."
                            className="w-full h-8 px-3 text-xs text-on-surface-variant bg-surface border border-outline-variant/70 rounded-lg focus:outline-none focus:border-primary transition-all"
                          />
                        </div>

                        {/* Tag & Weight Mappings */}
                        <div className="pt-2 border-t border-outline-variant/60 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-on-surface flex items-center gap-1.5">
                              <TagIcon className="w-3.5 h-3.5 text-primary" />
                              Pemetaan Tag & Bobot:
                            </span>

                            {/* Accessible Tag Combobox Dropdown */}
                            <TagCombobox
                              availableTags={availableTags}
                              selectedTagIds={opt.tags.map((t) => t.tagId)}
                              onSelectTag={(tagId) => handleAddTagToOption(qIdx, optIdx, tagId)}
                              triggerLabel="Tambah Tag"
                            />
                          </div>

                          {/* Mapped Tags List */}
                          {opt.tags.length === 0 ? (
                            <p className="text-[11px] text-status-error flex items-center gap-1 font-medium">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Wajib memiliki minimal 1 pemetaan tag rasa/suasana.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {opt.tags.map((t) => {
                                return (
                                  <div
                                    key={t.tagId}
                                    className="flex items-center gap-2 bg-surface-lowest px-2.5 py-1 rounded-lg border border-outline-variant text-xs shadow-2xs font-sans"
                                  >
                                    <span className="font-semibold text-on-surface">{t.tagName}</span>
                                    {t.tagDimension && (
                                      <span className="text-[10px] font-mono font-medium px-1.5 py-0.2 rounded bg-surface border border-outline-variant text-on-surface-variant">
                                        {t.tagDimension}
                                      </span>
                                    )}

                                    {/* Weight Editor Input */}
                                    <div className="flex items-center gap-1 ml-1 pl-1.5 border-l border-outline-variant">
                                      <label
                                        htmlFor={`weight-${opt.id}-${t.tagId}`}
                                        className="text-[10px] text-on-surface-variant font-medium"
                                      >
                                        Bobot:
                                      </label>
                                      <input
                                        id={`weight-${opt.id}-${t.tagId}`}
                                        type="number"
                                        min={1}
                                        max={10}
                                        value={t.weight}
                                        onChange={(e) =>
                                          handleUpdateTagWeight(
                                            qIdx,
                                            optIdx,
                                            t.tagId,
                                            parseInt(e.target.value, 10) || 1
                                          )
                                        }
                                        className="w-10 h-6 px-1 text-center text-xs font-bold font-mono text-primary bg-surface border border-outline-variant rounded focus:outline-none focus:border-primary"
                                      />
                                    </div>

                                    {/* Remove Tag Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveTagFromOption(qIdx, optIdx, t.tagId)}
                                      title={`Hapus tag ${t.tagName}`}
                                      aria-label={`Hapus tag ${t.tagName}`}
                                      className="text-on-surface-variant/50 hover:text-status-error p-0.5 ml-0.5 transition-colors"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Info Footer Note */}
      <div className="p-4 rounded-xl bg-surface border border-outline-variant flex items-start gap-3 text-xs text-on-surface-variant leading-relaxed">
        <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
        <div>
          <strong className="text-on-surface font-semibold">Catatan Operasional:</strong> Opsi yang
          dinonaktifkan tidak akan ditampilkan di layar kuis tamu, namun tetap tersimpan pada riwayat database.
          Jika pelanggan memilih opsi yang baru dinonaktifkan saat sesi kuis berlangsung, sistem
          secara otomatis mengalihkan rekomendasi ke menu terpopuler (*graceful fallback*).
        </div>
      </div>
    </div>
  )
}
