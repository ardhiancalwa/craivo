'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

export interface EmojiPickerPopoverProps {
  value: string
  onChange: (emoji: string) => void
  disabled?: boolean
  label?: string
}

// Preset kurasi emoji ramah kafe & suasana
const EMOJI_PRESETS = [
  '☕', '💻', '⚡', '🧘', '🍯', '🖤', '🍋', '🥛', 
  '🧊', '♨️', '🥐', '🍰', '🍵', '✨', '🌿', '🍓', 
  '🍫', '🎯', '🥑', '🥞', '🥪', '🔥', '🌸', '🥤'
]

export function EmojiPickerPopover({
  value,
  onChange,
  disabled = false,
  label = 'Pilih ikon emoji',
}: EmojiPickerPopoverProps) {
  const [isOpen, setIsOpen] = React.useState(false)
  const [customValue, setCustomValue] = React.useState('')
  const [openUpward, setOpenUpward] = React.useState(false)

  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)

  // Evaluasi ruang di viewport
  const checkPosition = React.useCallback(() => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom
    if (spaceBelow < 220 && rect.top > 220) {
      setOpenUpward(true)
    } else {
      setOpenUpward(false)
    }
  }, [])

  React.useEffect(() => {
    if (isOpen) {
      checkPosition()
    }
  }, [isOpen, checkPosition])

  // Click outside to close
  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  // Keyboard navigation Escape
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault()
      setIsOpen(false)
      triggerRef.current?.focus()
    }
  }

  const handleSelectEmoji = (emoji: string) => {
    onChange(emoji)
    setIsOpen(false)
    triggerRef.current?.focus()
  }

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (customValue.trim()) {
      onChange(customValue.trim())
      setCustomValue('')
      setIsOpen(false)
      triggerRef.current?.focus()
    }
  }

  const popoverId = React.useId()

  return (
    <div className="relative inline-block" ref={containerRef} onKeyDown={handleKeyDown}>
      {/* Trigger Button */}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={`${label}, ikon saat ini: ${value || '☕'}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        title="Klik untuk memilih ikon emoji"
        className={cn(
          'w-9 h-9 rounded-xl border flex items-center justify-center text-lg select-none transition-all font-emoji',
          'border-outline-variant bg-surface-lowest text-on-surface hover:bg-surface-container active:scale-95 shadow-2xs',
          'focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary',
          disabled && 'opacity-50 cursor-not-allowed active:scale-100'
        )}
      >
        <span>{value || '☕'}</span>
      </button>

      {/* Popover Panel */}
      {isOpen && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Pemilih Ikon Emoji"
          className={cn(
            'absolute z-50 w-56 p-2.5 rounded-xl bg-surface-lowest border border-outline-variant shadow-level2 font-sans',
            'animate-in fade-in-0 zoom-in-95 duration-100',
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
            'left-0'
          )}
        >
          <div className="text-[11px] font-semibold text-on-surface-variant mb-2 px-1">
            Pilih Ikon Cepat:
          </div>

          {/* Grid Presets */}
          <div className="grid grid-cols-6 gap-1 mb-2.5">
            {EMOJI_PRESETS.map((emoji) => {
              const isSelected = emoji === value
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleSelectEmoji(emoji)}
                  aria-label={`Pilih emoji ${emoji}`}
                  className={cn(
                    'w-7 h-7 rounded-lg text-sm flex items-center justify-center font-emoji transition-colors',
                    isSelected
                      ? 'bg-primary/10 border border-primary text-primary'
                      : 'hover:bg-surface-container text-on-surface'
                  )}
                >
                  {emoji}
                </button>
              )
            })}
          </div>

          {/* Custom Emoji Input Form */}
          <form onSubmit={handleCustomSubmit} className="pt-2 border-t border-outline-variant/60">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={4}
                value={customValue}
                onChange={(e) => setCustomValue(e.target.value)}
                placeholder="Emoji lain..."
                aria-label="Ketik emoji kustom"
                className="flex-1 px-2 py-1 text-xs rounded-lg bg-surface border border-outline-variant text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={!customValue.trim()}
                className="px-2 py-1 text-xs font-semibold rounded-lg bg-primary text-white hover:bg-primary-container disabled:opacity-40 transition-colors"
              >
                Gunakan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
