import { describe, it, expect } from 'vitest'
import { extractApiErrorMessage } from '../../src/lib/error-utils'

describe('extractApiErrorMessage Utility Tests', () => {
  it('extracts first fieldError from Zod validation details', () => {
    const errorJson = {
      error: 'VALIDATION_ERROR',
      details: {
        formErrors: [],
        fieldErrors: {
          description: ['Deskripsi menu minimal 10 karakter'],
          name: ['Nama menu minimal 3 karakter'],
        },
      },
    }

    const msg = extractApiErrorMessage(errorJson, 'Gagal menyimpan menu.')
    expect(msg).toBe('Deskripsi menu minimal 10 karakter')
  })

  it('extracts formErrors if fieldErrors is empty', () => {
    const errorJson = {
      error: 'VALIDATION_ERROR',
      details: {
        formErrors: ['Formulir tidak lengkap.'],
        fieldErrors: {},
      },
    }

    const msg = extractApiErrorMessage(errorJson, 'Fallback.')
    expect(msg).toBe('Formulir tidak lengkap.')
  })

  it('extracts explicit root message when available', () => {
    const errorJson = {
      error: 'CONFLICT',
      message: 'Nama atau slug kategori sudah digunakan.',
    }

    const msg = extractApiErrorMessage(errorJson, 'Fallback.')
    expect(msg).toBe('Nama atau slug kategori sudah digunakan.')
  })

  it('falls back to default message if json is null, empty or generic code', () => {
    expect(extractApiErrorMessage(null, 'Fallback.')).toBe('Fallback.')
    expect(extractApiErrorMessage({}, 'Fallback.')).toBe('Fallback.')
    expect(extractApiErrorMessage({ error: 'BAD_REQUEST' }, 'Fallback.')).toBe('Fallback.')
    expect(extractApiErrorMessage({ error: 'VALIDATION_ERROR' }, 'Fallback.')).toBe('Fallback.')
  })

  it('extracts custom descriptive error string if not standard error code', () => {
    const errorJson = {
      error: 'Format gambar tidak didukung.',
    }

    expect(extractApiErrorMessage(errorJson, 'Fallback.')).toBe('Format gambar tidak didukung.')
  })
})
