'use client'

interface AudioConfig {
  unlocked: boolean
  muted: boolean
  volume: number // 0.0 - 1.0
}

const STORAGE_KEY = 'cravio_kds_audio_config'

/**
 * Web Audio API synthesizer for cafe chime alerts.
 * Generates a pleasant two-tone acoustic chime (880 Hz -> 1320 Hz) natively without external mp3 dependencies.
 * Handles Autoplay Policy unlocks, volume control, mute toggling, and localStorage persistence.
 */
class AudioAlertService {
  private audioCtx: AudioContext | null = null
  private unlocked: boolean = false
  private muted: boolean = false
  private volume: number = 0.8

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(STORAGE_KEY)
        if (saved) {
          const parsed = JSON.parse(saved) as AudioConfig
          this.unlocked = !!parsed.unlocked
          this.muted = !!parsed.muted
          if (typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1) {
            this.volume = parsed.volume
          }
        }
      } catch {
        // Fallback silently if storage unavailable
      }
    }
  }

  private saveConfig() {
    if (typeof window === 'undefined') return
    try {
      const config: AudioConfig = {
        unlocked: this.unlocked,
        muted: this.muted,
        volume: this.volume,
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
    } catch {
      // Ignore storage errors
    }
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null

    if (!this.audioCtx) {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AudioCtxClass) {
        this.audioCtx = new AudioCtxClass()
      }
    }

    if (this.audioCtx && this.audioCtx.state === 'suspended' && this.unlocked) {
      this.audioCtx.resume().catch(() => {})
    }

    return this.audioCtx
  }

  /**
   * Explicitly unlocks the Web Audio API on user gesture (e.g. click "Aktifkan Audio Dapur").
   * Satisfies browser Autoplay Policy without external MP3 files.
   */
  public async unlockAudio(): Promise<boolean> {
    try {
      const ctx = this.getAudioContext()
      if (!ctx) return false

      if (ctx.state === 'suspended') {
        await ctx.resume()
      }

      // Play an imperceptible silent buffer to seal autoplay permission
      const buffer = ctx.createBuffer(1, 1, 22050)
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(ctx.destination)
      source.start(0)

      this.unlocked = true
      this.saveConfig()
      return true
    } catch (err) {
      console.warn('Failed to unlock Web Audio API:', err)
      return false
    }
  }

  public isAudioUnlocked(): boolean {
    return this.unlocked
  }

  public isAudioMuted(): boolean {
    return this.muted
  }

  public setMuted(muted: boolean) {
    this.muted = muted
    this.saveConfig()
  }

  public getVolume(): number {
    return this.volume
  }

  public setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, volume))
    this.saveConfig()
  }

  /**
   * Plays a warm two-tone acoustic bell chime for new incoming paid orders.
   * Tone 1: 880 Hz (A5) -> Tone 2: 1320 Hz (E6 - harmonic fifth)
   * Returns true if chime was synthesised, false if muted, locked, or unavailable.
   */
  public playChime(): boolean {
    return this.playNewOrderAlert()
  }

  /**
   * 1. Alert Pesanan Baru Masuk (Kasir, Admin, Barista)
   * Warm two-tone acoustic bell chime (880 Hz -> 1320 Hz)
   */
  public playNewOrderAlert(): boolean {
    if (this.muted || this.volume <= 0) return false

    try {
      const ctx = this.getAudioContext()
      if (!ctx) return false

      const now = ctx.currentTime
      const baseGain = this.volume

      // Tone 1: 880 Hz (A5)
      const osc1 = ctx.createOscillator()
      const gain1 = ctx.createGain()
      osc1.type = 'sine'
      osc1.frequency.setValueAtTime(880, now)
      gain1.gain.setValueAtTime(baseGain * 0.35, now)
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.8)
      osc1.connect(gain1)
      gain1.connect(ctx.destination)
      osc1.start(now)
      osc1.stop(now + 0.8)

      // Tone 2: 1320 Hz (E6 - harmonic fifth)
      const osc2 = ctx.createOscillator()
      const gain2 = ctx.createGain()
      osc2.type = 'sine'
      osc2.frequency.setValueAtTime(1320, now + 0.12)
      gain2.gain.setValueAtTime(baseGain * 0.3, now + 0.12)
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 1.2)
      osc2.connect(gain2)
      gain2.connect(ctx.destination)
      osc2.start(now + 0.12)
      osc2.stop(now + 1.2)

      return true
    } catch (err) {
      console.warn('Audio new order alert failed (autoplay restrictions):', err)
      return false
    }
  }

  /**
   * 2. Alert Step Dapur: Mulai Dibuat (COOKING)
   * Energetic double-pulse confirmation (523 Hz -> 659 Hz, C5 -> E5)
   */
  public playStepCooking(): boolean {
    if (this.muted || this.volume <= 0) return false

    try {
      const ctx = this.getAudioContext()
      if (!ctx) return false

      const now = ctx.currentTime
      const baseGain = this.volume

      // Pulse 1: 523 Hz (C5)
      const osc1 = ctx.createOscillator()
      const gain1 = ctx.createGain()
      osc1.type = 'triangle'
      osc1.frequency.setValueAtTime(523.25, now)
      gain1.gain.setValueAtTime(baseGain * 0.28, now)
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
      osc1.connect(gain1)
      gain1.connect(ctx.destination)
      osc1.start(now)
      osc1.stop(now + 0.22)

      // Pulse 2: 659 Hz (E5)
      const osc2 = ctx.createOscillator()
      const gain2 = ctx.createGain()
      osc2.type = 'triangle'
      osc2.frequency.setValueAtTime(659.25, now + 0.14)
      gain2.gain.setValueAtTime(baseGain * 0.32, now + 0.14)
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.45)
      osc2.connect(gain2)
      gain2.connect(ctx.destination)
      osc2.start(now + 0.14)
      osc2.stop(now + 0.45)

      return true
    } catch (err) {
      console.warn('Audio step cooking failed:', err)
      return false
    }
  }

  /**
   * 3. Alert Step Dapur: Siap Saji (READY)
   * Cheerful ascending triad bell (587 Hz -> 880 Hz -> 1174 Hz, D5 -> A5 -> D6)
   */
  public playStepReady(): boolean {
    if (this.muted || this.volume <= 0) return false

    try {
      const ctx = this.getAudioContext()
      if (!ctx) return false

      const now = ctx.currentTime
      const baseGain = this.volume

      // Note 1: 587 Hz (D5)
      const osc1 = ctx.createOscillator()
      const gain1 = ctx.createGain()
      osc1.type = 'sine'
      osc1.frequency.setValueAtTime(587.33, now)
      gain1.gain.setValueAtTime(baseGain * 0.25, now)
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.4)
      osc1.connect(gain1)
      gain1.connect(ctx.destination)
      osc1.start(now)
      osc1.stop(now + 0.4)

      // Note 2: 880 Hz (A5)
      const osc2 = ctx.createOscillator()
      const gain2 = ctx.createGain()
      osc2.type = 'sine'
      osc2.frequency.setValueAtTime(880, now + 0.12)
      gain2.gain.setValueAtTime(baseGain * 0.3, now + 0.12)
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.6)
      osc2.connect(gain2)
      gain2.connect(ctx.destination)
      osc2.start(now + 0.12)
      osc2.stop(now + 0.6)

      // Note 3: 1174.66 Hz (D6)
      const osc3 = ctx.createOscillator()
      const gain3 = ctx.createGain()
      osc3.type = 'sine'
      osc3.frequency.setValueAtTime(1174.66, now + 0.24)
      gain3.gain.setValueAtTime(baseGain * 0.35, now + 0.24)
      gain3.gain.exponentialRampToValueAtTime(0.001, now + 0.9)
      osc3.connect(gain3)
      gain3.connect(ctx.destination)
      osc3.start(now + 0.24)
      osc3.stop(now + 0.9)

      return true
    } catch (err) {
      console.warn('Audio step ready failed:', err)
      return false
    }
  }

  /**
   * 4. Alert Step Dapur: Selesai Diantar (COMPLETED)
   * Gentle mellow descending chime (783.99 Hz -> 523.25 Hz, G5 -> C5)
   */
  public playStepCompleted(): boolean {
    if (this.muted || this.volume <= 0) return false

    try {
      const ctx = this.getAudioContext()
      if (!ctx) return false

      const now = ctx.currentTime
      const baseGain = this.volume

      // Tone 1: 783.99 Hz (G5)
      const osc1 = ctx.createOscillator()
      const gain1 = ctx.createGain()
      osc1.type = 'sine'
      osc1.frequency.setValueAtTime(783.99, now)
      gain1.gain.setValueAtTime(baseGain * 0.25, now)
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.5)
      osc1.connect(gain1)
      gain1.connect(ctx.destination)
      osc1.start(now)
      osc1.stop(now + 0.5)

      // Tone 2: 523.25 Hz (C5)
      const osc2 = ctx.createOscillator()
      const gain2 = ctx.createGain()
      osc2.type = 'sine'
      osc2.frequency.setValueAtTime(523.25, now + 0.15)
      gain2.gain.setValueAtTime(baseGain * 0.22, now + 0.15)
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.75)
      osc2.connect(gain2)
      gain2.connect(ctx.destination)
      osc2.start(now + 0.15)
      osc2.stop(now + 0.75)

      return true
    } catch (err) {
      console.warn('Audio step completed failed:', err)
      return false
    }
  }

  /**
   * 5. Alert Kasir: Pembayaran Diterima / Lunas (Cash Register Coin Ding)
   * High crisp double-ping (1760 Hz -> 2637 Hz, A6 -> E7)
   */
  public playCashChime(): boolean {
    if (this.muted || this.volume <= 0) return false

    try {
      const ctx = this.getAudioContext()
      if (!ctx) return false

      const now = ctx.currentTime
      const baseGain = this.volume

      // Ping 1: 1760 Hz
      const osc1 = ctx.createOscillator()
      const gain1 = ctx.createGain()
      osc1.type = 'sine'
      osc1.frequency.setValueAtTime(1760, now)
      gain1.gain.setValueAtTime(baseGain * 0.25, now)
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.3)
      osc1.connect(gain1)
      gain1.connect(ctx.destination)
      osc1.start(now)
      osc1.stop(now + 0.3)

      // Ping 2: 2637 Hz
      const osc2 = ctx.createOscillator()
      const gain2 = ctx.createGain()
      osc2.type = 'sine'
      osc2.frequency.setValueAtTime(2637, now + 0.08)
      gain2.gain.setValueAtTime(baseGain * 0.28, now + 0.08)
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.5)
      osc2.connect(gain2)
      gain2.connect(ctx.destination)
      osc2.start(now + 0.08)
      osc2.stop(now + 0.5)

      return true
    } catch (err) {
      console.warn('Audio cash chime failed:', err)
      return false
    }
  }
}

export const audioAlert = new AudioAlertService()
