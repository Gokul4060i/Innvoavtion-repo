import { useMemo, useState, useEffect, useRef } from 'react';
import { Search, ArrowUpDown, ArrowUp, ArrowDown, X } from 'lucide-react';
import { Pagination } from './Navigation';
import { SkeletonRows, EmptyState, ErrorState } from './Feedback';
import { Select } from './Form';
import { cn } from '@/utils/format';

/**
 * Reusable table with search, select filters, column sorting and pagination.
 *
 * Client mode (default): filters/sorts/pages the rows it is given — for short lists.
 * Remote mode (`remote` + `total` + `onQueryChange`): emits { q, page, sort, ...filters } so the
 * page can fetch exactly one page from the API; rows are rendered as given.
 *
 * columns: [{ key, header, cell?(row), sortValue?(row), className?, hideBelow?: 'sm'|'md'|'lg', align?: 'right' }]
 * filters: [{ key, label, options: [{value,label}], match?(row, value) }]
 */
export function DataTable({
  data = [],
  columns,
  searchKeys = [],
  searchPlaceholder = 'Search…',
  filters = [],
  pageSize = 10,
  loading,
  error,
  onRetry,
  emptyTitle = 'Nothing here yet',
  emptyDescription,
  emptyAction,
  toolbar,
  onRowClick,
  rowKey = (r) => r.id,
  initialSort,
  caption,
  onFilteredChange,
  remote = false,
  total: remoteTotal = 0,
  onQueryChange,
}) {
  const [query, setQuery] = useState('');
  const [filterValues, setFilterValues] = useState({});
  const [sort, setSort] = useState(initialSort || null);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    let rows = data;
    if (remote) return rows;
    if (query && searchKeys.length) {
      const q = query.toLowerCase();
      rows = rows.filter((r) => searchKeys.some((k) => String(typeof k === 'function' ? k(r) : r[k] ?? '').toLowerCase().includes(q)));
    }
    filters.forEach((f) => {
      const v = filterValues[f.key];
      if (v) rows = rows.filter((r) => (f.match ? f.match(r, v) : String(r[f.key]) === v));
    });
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      const get = col?.sortValue || ((r) => r[sort.key]);
      rows = [...rows].sort((a, b) => {
        const x = get(a);
        const y = get(b);
        const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''));
        return sort.dir === 'asc' ? cmp : -cmp;
      });
    }
    return rows;
  }, [data, query, searchKeys, filters, filterValues, sort, columns, remote]);

  // Remote mode: report the query (search debounced) so the caller can fetch that page.
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  useEffect(() => {
    if (!remote || !onQueryChange) return;
    const col = sort && columnsRef.current.find((c) => c.key === sort.key);
    const sortKey = col?.sortKey || sort?.key;
    onQueryChange({ q: debouncedQuery || undefined, page, sort: sort ? `${sort.dir === 'desc' ? '-' : ''}${sortKey}` : undefined, ...filterValues });
  }, [remote, onQueryChange, debouncedQuery, page, sort, filterValues]);

  useEffect(() => {
    setPage(1);
  }, [query, filterValues, sort]);
  useEffect(() => {
    onFilteredChange?.(filtered);
  }, [filtered, onFilteredChange]);

  const totalRows = remote ? remoteTotal : filtered.length;
  const pages = Math.max(1, Math.ceil(totalRows / pageSize));
  const current = Math.min(page, pages);
  const rows = remote ? filtered : filtered.slice((current - 1) * pageSize, current * pageSize);
  const activeFilters = Object.values(filterValues).filter(Boolean).length + (query ? 1 : 0);
  const hide = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' };

  const toggleSort = (key) =>
    setSort((s) => (s?.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : null));

  return (
    <div className="card overflow-hidden">
      {(searchKeys.length > 0 || filters.length > 0 || toolbar) && (
        <div className="flex flex-col gap-3 border-b border-line p-3 sm:flex-row sm:flex-wrap sm:items-center sm:p-4">
          {searchKeys.length > 0 && (
            <div className="relative min-w-0 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="h-10 w-full rounded-md border border-line bg-sunken pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] hover:border-line-strong focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20"
              />
            </div>
          )}
          {filters.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:flex">
              {filters.map((f) => (
                <Select
                  key={f.key}
                  aria-label={f.label}
                  className="sm:w-40"
                  value={filterValues[f.key] || ''}
                  onChange={(e) => setFilterValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  placeholder={f.label}
                  options={f.options}
                />
              ))}
            </div>
          )}
          {activeFilters > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilterValues({});
              }}
              className="inline-flex items-center gap-1 self-start text-sm text-ink-muted hover:text-ink sm:self-center"
            >
              <X className="h-3.5 w-3.5" /> Clear
            </button>
          )}
          {toolbar && <div className="flex flex-wrap gap-2 sm:ml-auto">{toolbar}</div>}
        </div>
      )}

      {loading ? (
        <SkeletonRows rows={Math.min(pageSize, 6)} className="p-4" />
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : totalRows === 0 ? (
        <EmptyState
          title={activeFilters ? 'No matches' : emptyTitle}
          description={activeFilters ? 'Try a different search or clear the filters.' : emptyDescription}
          action={activeFilters ? null : emptyAction}
        />
      ) : (
        <>
          <div className="scrollbar-thin relative overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              {caption && <caption className="sr-only">{caption}</caption>}
              <thead className="bg-sunken text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                <tr>
                  {columns.map((c) => (
                    <th key={c.key} scope="col" className={cn('px-4 py-3 font-medium', c.align === 'right' && 'text-right', c.hideBelow && hide[c.hideBelow], c.className)} aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                      {c.sortable ? (
                        <button type="button" onClick={() => toggleSort(c.key)} className={cn('inline-flex items-center gap-1 uppercase hover:text-gold-600', c.align === 'right' && 'flex-row-reverse')}>
                          {c.header}
                          {sort?.key === c.key ? sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" /> : <ArrowUpDown className="h-3 w-3 opacity-50" />}
                        </button>
                      ) : (
                        c.header
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr
                    key={rowKey(r)}
                    onClick={onRowClick ? () => onRowClick(r) : undefined}
                    onKeyDown={onRowClick ? (e) => e.key === 'Enter' && e.target === e.currentTarget && onRowClick(r) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    className={cn('transition-colors', onRowClick ? 'cursor-pointer hover:bg-overlay' : 'hover:bg-overlay')}
                  >
                    {columns.map((c) => (
                      <td key={c.key} className={cn('px-4 py-3 align-middle', c.align === 'right' && 'text-right', c.hideBelow && hide[c.hideBelow], c.className)}>
                        {c.cell ? c.cell(r) : r[c.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col items-center justify-between gap-3 border-t border-line px-4 py-3 sm:flex-row">
            <p className="text-xs text-ink-muted">
              Showing {(current - 1) * pageSize + 1}–{Math.min(current * pageSize, totalRows)} of {totalRows}
            </p>
            <Pagination page={current} pages={pages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
