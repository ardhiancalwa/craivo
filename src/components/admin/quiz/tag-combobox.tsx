'use client'

import * as React from 'react'
import { Plus, Search, X, Check } from 'lucide-react'
import type { TagDimension } from '@prisma/client'
import { cn } from '@/lib/utils'

export interface TagOption {
  id: string
  name: string
  slug: string
  dimension: TagDimension
}

export interface TagComboboxProps {
  availableTags: TagOption[]
  selectedTagIds: string[]
  onSelectTag: (tagId: string) => void
  disabled?: boolean
  triggerLabel?: string
}

const DIMENSION_LABELS: Record<TagDimension, string> = {
  MOOD: 'Suasana',
  FLAVOR: 'Rasa',
  FORMAT: 'Format/Suhu',
}

export function TagCombobox({
  availableTags,
  selectedTagIds,
  onSelectTag,
  disabled = false,
  triggerLabel = 'Tambah Tag',
}: TagComboboxProps) {
  const [isOpen, setIsOpen] = React.useState(false)
  const [searchQuery, setSearchQuery] = React.useState('')
  const [highlightedIndex, setHighlightedIndex] = React.useState(0)
  const [openUpward, setOpenUpward] = React.useState(false)

  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerButtonRef = React.useRef<HTMLButtonElement>(null)
  const searchInputRef = React.useRef<HTMLInputElement>(null)
  const listboxRef = React.useRef<HTMLUListElement>(null)

  // Filter tag: sembunyikan tag yang sudah terpasang pada opsi ini
  const unselectedTags = React.useMemo(() => {
    return availableTags.filter((t) => !selectedTagIds.includes(t.id))
  }, [availableTags, selectedTagIds])

  // Filter pencarian berdasarkan nama tag, slug, atau dimensi
  const filteredTags = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return unselectedTags
    return unselectedTags.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        t.dimension.toLowerCase().includes(q) ||
        DIMENSION_LABELS[t.dimension]?.toLowerCase().includes(q)
    )
  }, [unselectedTags, searchQuery])

  // Reset highlight index jika filteredTags berubah
  React.useEffect(() => {
    setHighlightedIndex(0)
  }, [filteredTags.length])

  // Evaluasi posisi popover (apakah perlu terbuka ke atas jika mepet bawah viewport)
  const checkPosition = React.useCallback(() => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom
    const dropdownHeight = 280
    if (spaceBelow < dropdownHeight && rect.top > dropdownHeight) {
      setOpenUpward(true)
    } else {
      setOpenUpward(false)
    }
  }, [])

  // Fokus ke input pencarian saat terbuka
  React.useEffect(() => {
    if (isOpen) {
      checkPosition()
      const timer = setTimeout(() => {
        searchInputRef.current?.focus()
      }, 50)
      return () => clearTimeout(timer)
    } else {
      setSearchQuery('')
    }
  }, [isOpen, checkPosition])

  // Click outside listener
  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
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

  // Scroll item terpilih ke dalam view
  React.useEffect(() => {
    if (!isOpen || !listboxRef.current) return
    const activeEl = listboxRef.current.children[highlightedIndex] as HTMLElement
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' })
    }
  }, [highlightedIndex, isOpen])

  const handleSelect = (tagId: string) => {
    onSelectTag(tagId)
    setIsOpen(false)
    triggerButtonRef.current?.focus()
  }

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        setIsOpen(true)
      }
      return
    }

    switch (e.key) {
      case 'Escape':
        e.preventDefault()
        setIsOpen(false)
        triggerButtonRef.current?.focus()
        break
      case 'ArrowDown':
        e.preventDefault()
        setHighlightedIndex((prev) => (prev < filteredTags.length - 1 ? prev + 1 : 0))
        break
      case 'ArrowUp':
        e.preventDefault()
        setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : filteredTags.length - 1))
        break
      case 'Enter':
        e.preventDefault()
        if (filteredTags[highlightedIndex]) {
          handleSelect(filteredTags[highlightedIndex].id)
        }
        break
      case 'Tab':
        setIsOpen(false)
        break
    }
  }

  const listboxId = React.useId()

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      {/* Trigger Button */}
      <button
        ref={triggerButtonRef}
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={`${triggerLabel} untuk opsi ini`}
        className={cn(
          'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-semibold font-sans transition-all select-none',
          'border-outline-variant bg-surface-lowest text-on-surface hover:bg-surface-container active:scale-95',
          'focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary',
          disabled && 'opacity-50 cursor-not-allowed active:scale-100'
        )}
      >
        <Plus className="h-3.5 w-3.5 text-primary shrink-0" />
        <span>{triggerLabel}</span>
      </button>

      {/* Popover Dropdown Panel */}
      {isOpen && (
        <div
          className={cn(
            'absolute z-50 w-72 sm:w-80 rounded-xl bg-surface-lowest border border-outline-variant shadow-level2 font-sans',
            'animate-in fade-in-0 zoom-in-95 duration-100',
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
            'right-0'
          )}
        >
          {/* Header & Search Input */}
          <div className="p-2 border-b border-outline-variant/70">
            <div className="relative flex items-center">
              <Search className="absolute left-2.5 h-3.5 w-3.5 text-on-surface-variant/60 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Cari nama atau dimensi tag..."
                aria-label="Cari nama tag"
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-surface border border-outline-variant text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none focus:border-primary focus:bg-white"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Bersihkan pencarian"
                  className="absolute right-2 p-0.5 rounded text-on-surface-variant/60 hover:text-on-surface"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Tag Options List */}
          <ul
            id={listboxId}
            ref={listboxRef}
            role="listbox"
            tabIndex={-1}
            aria-label="Daftar tag yang tersedia"
            className="max-h-56 overflow-y-auto p-1.5 space-y-0.5 focus:outline-none"
          >
            {filteredTags.length === 0 ? (
              <li className="py-6 text-center text-xs text-on-surface-variant/70 select-none">
                {unselectedTags.length === 0
                  ? 'Semua tag master sudah terpasang pada opsi ini.'
                  : 'Tidak ada tag yang cocok dengan pencarian.'}
              </li>
            ) : (
              filteredTags.map((tag, idx) => {
                const isHighlighted = idx === highlightedIndex

                return (
                  <li
                    key={tag.id}
                    id={`tag-opt-${tag.id}`}
                    role="option"
                    aria-selected={isHighlighted}
                    onClick={() => handleSelect(tag.id)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={cn(
                      'flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer select-none transition-colors',
                      isHighlighted
                        ? 'bg-surface-container text-on-surface'
                        : 'text-on-surface hover:bg-surface-container/60'
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-on-surface truncate">{tag.name}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-surface border border-outline-variant text-on-surface-variant">
                        {tag.dimension}
                      </span>
                      {isHighlighted && <Check className="h-3.5 w-3.5 text-primary" />}
                    </div>
                  </li>
                )
              })
            )}
          </ul>

          {/* Footer Guidance */}
          <div className="px-3 py-1.5 bg-surface-container-low border-t border-outline-variant/60 text-[10px] text-on-surface-variant/70 flex items-center justify-between">
            <span>↑↓ navigasi • Enter pilih • Esc tutup</span>
            <span>{filteredTags.length} tag</span>
          </div>
        </div>
      )}
    </div>
  )
}
