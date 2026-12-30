'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 20

/** Splits rows into pages, staying in range when a filter shortens the list. */
export function usePages<T>(rows: T[]) {
  const [wanted, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const page = Math.min(wanted, pages - 1)
  return { page, pages, setPage, total: rows.length, visible: rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) }
}

export function Pager({ page, pages, setPage, total }: {
  page: number
  pages: number
  setPage: (page: number) => void
  total: number
}) {
  if (total === 0) return null
  return (
    <div className="flex items-center justify-between gap-4 border-t px-5 py-3 text-sm text-muted-foreground">
      <p className="tabular-nums">
        {page * PAGE_SIZE + 1} to {Math.min((page + 1) * PAGE_SIZE, total)} of {total}
      </p>
      {pages > 1 && (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="sm" aria-label="Next page" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
            <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  )
}

/** Search box with a row of filters, sitting on top of a table. */
export function TableTools({ query, onQuery, placeholder, options, value, onValue }: {
  query: string
  onQuery: (query: string) => void
  placeholder: string
  options: { value: string; label: string }[]
  value: string
  onValue: (value: string) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b p-4">
      <div className="relative min-w-56 flex-1">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" value={query} onChange={e => onQuery(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="pl-9" />
      </div>
      <div className="flex max-w-full overflow-x-auto rounded-lg bg-secondary p-1" role="group" aria-label="Filter">
        {options.map(o => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onValue(o.value)}
            className={cn(
              'whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-semibold transition-colors',
              value === o.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
