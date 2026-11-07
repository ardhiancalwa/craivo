'use client'

import * as React from 'react'

export interface ScreenWakeLockState {
  isSupported: boolean
  isLocked: boolean
  requestLock: () => Promise<boolean>
  releaseLock: () => Promise<void>
}

/**
 * Custom React hook to acquire and maintain Screen Wake Lock API.
 * Keeps tablet / mobile screen awake during cafe operational shifts (KDS, POS).
 * Automatically re-acquires lock upon tab refocus or document visibility change.
 */
export function useScreenWakeLock(autoRequest: boolean = true): ScreenWakeLockState {
  const [isSupported, setIsSupported] = React.useState(false)
  const [isLocked, setIsLocked] = React.useState(false)
  const sentinelRef = React.useRef<WakeLockSentinel | null>(null)

  const requestLock = React.useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('wakeLock' in navigator)) {
      return false
    }

    try {
      if (sentinelRef.current && !sentinelRef.current.released) {
        setIsLocked(true)
        return true
      }

      const sentinel = await navigator.wakeLock.request('screen')
      sentinelRef.current = sentinel

      sentinel.addEventListener('release', () => {
        setIsLocked(false)
        sentinelRef.current = null
      })

      setIsLocked(true)
      return true
    } catch {
      // Browser might reject wake lock if battery is low or page hidden
      setIsLocked(false)
      return false
    }
  }, [])

  const releaseLock = React.useCallback(async () => {
    try {
      if (sentinelRef.current) {
        await sentinelRef.current.release()
        sentinelRef.current = null
      }
    } finally {
      setIsLocked(false)
    }
  }, [])

  React.useEffect(() => {
    const supported = typeof window !== 'undefined' && 'wakeLock' in navigator
    setIsSupported(supported)

    if (!supported) return

    if (autoRequest) {
      requestLock()
    }

    // Re-acquire lock when page visibility returns to 'visible'
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && autoRequest) {
        requestLock()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (sentinelRef.current) {
        sentinelRef.current.release().catch(() => {})
      }
    }
  }, [autoRequest, requestLock])

  return {
    isSupported,
    isLocked,
    requestLock,
    releaseLock,
  }
}

