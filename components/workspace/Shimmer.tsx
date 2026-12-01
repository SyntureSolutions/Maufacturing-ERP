import React from 'react';

export function DocListShimmer({
  title,
  columns,
  rows = 10,
  chips = 4,
}: {
  title: string;
  columns: { label: string; width?: number; num?: boolean }[];
  rows?: number;
  chips?: number;
}) {
  return (
    <section className="px-doc px-list" aria-busy="true" aria-label={`Loading ${title}`}>
      <header className="px-doc__head">
        <h1 className="px-doc__no">{title}</h1>
        <span className="px-shimmer" style={{ width: 82, height: 16 }} />
      </header>
      <div className="px-doc__section px-list__filters">
        <span className="px-shimmer" style={{ width: 280, height: 34, borderRadius: 6 }} />
        <span className="px-shimmer" style={{ width: 88, height: 32, borderRadius: 6, marginLeft: 'auto' }} />
      </div>
      {chips > 0 && (
        <div className="px-doc__section px-list__chips">
          {Array.from({ length: chips }).map((_, i) => (
            <span key={i} className="px-shimmer" style={{ width: 76 + (i % 3) * 18, height: 30, borderRadius: 999 }} />
          ))}
        </div>
      )}
      <div className="px-doc__section">
        <div className="px-table-wrap">
          <table className="px-table">
            <thead>
              <tr>
                {columns.map(c => (
                  <th key={c.label} className={c.num ? 'num' : undefined} style={c.width ? { width: c.width } : undefined}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rows }).map((_, rIdx) => (
                <tr key={rIdx}>
                  {columns.map((c, cIdx) => (
                    <td key={c.label} className={c.num ? 'num' : undefined}>
                      <span
                        className="px-shimmer"
                        style={{
                          width: c.num ? '55%' : cIdx % 2 === 0 ? '78%' : '64%',
                          height: 14,
                          marginLeft: c.num ? 'auto' : undefined,
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function TableShimmer({
  rows = 8,
  cols = 6,
  className = '',
}: {
  rows?: number;
  cols?: number;
  className?: string;
}) {
  return (
    <div className={`rounded-xl border border-[var(--px-line)] bg-white p-4 shadow-xs ${className}`} aria-busy="true">
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="px-shimmer" style={{ width: 180, height: 20 }} />
        <span className="px-shimmer" style={{ width: 120, height: 30, borderRadius: 6 }} />
      </div>
      <div className="space-y-2.5">
        <div className="grid gap-3 border-b border-[var(--px-line)] pb-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((_, i) => (
            <span key={i} className="px-shimmer" style={{ width: '65%', height: 12 }} />
          ))}
        </div>
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="grid gap-3 py-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((_, c) => (
              <span key={c} className="px-shimmer" style={{ width: (r + c) % 2 === 0 ? '82%' : '62%', height: 14 }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PageShimmer({
  cards = 4,
  rows = 8,
  cols = 6,
}: {
  cards?: number;
  rows?: number;
  cols?: number;
}) {
  return (
    <div className="space-y-4 p-1" aria-busy="true">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <span className="px-shimmer" style={{ width: 220, height: 24 }} />
          <span className="px-shimmer" style={{ width: 320, height: 14 }} />
        </div>
        <span className="px-shimmer" style={{ width: 140, height: 34, borderRadius: 8 }} />
      </div>
      {cards > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: cards }).map((_, i) => (
            <div key={i} className="rounded-xl border border-[var(--px-line)] bg-white p-4 shadow-xs space-y-2">
              <span className="px-shimmer" style={{ width: '55%', height: 12 }} />
              <span className="px-shimmer" style={{ width: '40%', height: 24 }} />
            </div>
          ))}
        </div>
      )}
      <TableShimmer rows={rows} cols={cols} />
    </div>
  );
}

export function DetailShimmer({ title = 'Loading record…' }: { title?: string }) {
  return (
    <div className="px-doc" aria-busy="true" aria-label={title}>
      <div className="px-doc__head">
        <span className="px-shimmer" style={{ width: 180, height: 22 }} />
        <span className="px-shimmer" style={{ width: 84, height: 22, borderRadius: 999 }} />
      </div>
      <div className="px-doc__section px-fields">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="px-field">
            <span className="px-shimmer" style={{ width: '45%', height: 11 }} />
            <span className="px-shimmer" style={{ width: '100%', height: 34, borderRadius: 6 }} />
          </div>
        ))}
      </div>
      <div className="px-doc__section">
        <TableShimmer rows={5} cols={5} />
      </div>
    </div>
  );
}
