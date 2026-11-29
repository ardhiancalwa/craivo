/**
 * Extracts a user-friendly, specific error message from an API response JSON.
 * Accurately parses Zod validation details (fieldErrors, formErrors), explicit messages,
 * and conflict/bad-request strings before falling back to a generic default.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function extractApiErrorMessage(json: any, fallbackMessage: string = 'Terjadi kesalahan pada sistem.'): string {
  if (!json) return fallbackMessage

  // 1. Zod fieldErrors: { fieldName: ['Deskripsi menu minimal 10 karakter', ...] }
  if (json.details?.fieldErrors && typeof json.details.fieldErrors === 'object') {
    const errorLists = Object.values(json.details.fieldErrors)
    for (const msgs of errorLists) {
      if (Array.isArray(msgs) && msgs.length > 0 && typeof msgs[0] === 'string') {
        return msgs[0]
      }
    }
  }

  // 2. Zod formErrors: ['Pesan error umum Zod', ...]
  if (Array.isArray(json.details?.formErrors) && json.details.formErrors.length > 0) {
    if (typeof json.details.formErrors[0] === 'string') {
      return json.details.formErrors[0]
    }
  }

  // 3. Array of error strings in details: ['Pesan error', ...]
  if (Array.isArray(json.details) && json.details.length > 0) {
    if (typeof json.details[0] === 'string') {
      return json.details[0]
    }
  }

  // 4. Explicit message in root object (e.g. { message: "Nama atau slug kategori sudah digunakan." })
  if (json.message && typeof json.message === 'string' && json.message.trim().length > 0) {
    return json.message.trim()
  }

  // 5. Explicit error field if it's descriptive text (not just generic code like VALIDATION_ERROR)
  if (
    json.error &&
    typeof json.error === 'string' &&
    !['VALIDATION_ERROR', 'BAD_REQUEST', 'INTERNAL_SERVER_ERROR', 'UNAUTHORIZED', 'FORBIDDEN', 'CONFLICT'].includes(
      json.error
    )
  ) {
    return json.error.trim()
  }

  return fallbackMessage
}
