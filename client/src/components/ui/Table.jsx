import { useEffect, useMemo, useState } from 'react';
import { Button } from './Button.jsx';
import { EmptyState } from './EmptyState.jsx';
import { Icon } from './Icon.jsx';
import { LoadingIndicator } from './LoadingIndicator.jsx';
import { SearchInput } from './SearchInput.jsx';
import { Select } from './Input.jsx';

export function TableContainer({ children, className = '', label = 'Scrollable table' }) {
  return <div className={`scrollbar-subtle overflow-x-auto ${className}`} role="region" aria-label={label} tabIndex="0">{children}</div>;
}

export function Table({ children, className = '', minWidth = '680px' }) {
  return <table style={{ minWidth }} className={`w-full border-collapse text-left text-sm ${className}`}>{children}</table>;
}

function columnValue(column, row) {
  if (typeof column.accessor === 'function') return column.accessor(row);
  return row[column.accessor || column.key];
}

function compareValues(left, right) {
  if (left instanceof Date && right instanceof Date) return left.getTime() - right.getTime();
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  return String(left ?? '').localeCompare(String(right ?? ''), undefined, { numeric: true, sensitivity: 'base' });
}

export function DataTable({
  columns = [],
  data = [],
  getRowId = (row, index) => row.id ?? row.expenseId ?? row.employeeId ?? index,
  caption = 'Data table',
  loading = false,
  emptyTitle = 'No results found',
  emptyDescription = 'Try adjusting the search or filters.',
  emptyAction,
  searchable = false,
  searchValue,
  onSearchChange,
  searchLabel = 'Search rows',
  searchPlaceholder = 'Search...',
  filters = [],
  toolbar,
  sortable = false,
  sortBy,
  sortDirection = 'asc',
  onSort,
  rowActions,
  paginate = false,
  page,
  pageSize = 10,
  totalItems,
  onPageChange,
  className = ''
}) {
  const [localSearch, setLocalSearch] = useState('');
  const [localPage, setLocalPage] = useState(1);
  const [localSort, setLocalSort] = useState({ key: '', direction: 'asc' });
  const search = searchValue ?? localSearch;
  const activePage = page ?? localPage;
  const activeSortBy = sortBy ?? localSort.key;
  const activeSortDirection = sortBy ? sortDirection : localSort.direction;
  const safePageSize = Math.max(1, pageSize);

  useEffect(() => {
    if (page === undefined && !onPageChange) setLocalPage(1);
  }, [data, onPageChange, page]);

  const filteredData = useMemo(() => {
    if (!searchable || onSearchChange || !search.trim()) return data;
    const query = search.trim().toLocaleLowerCase();
    return data.filter((row) => columns.some((column) => String(columnValue(column, row) ?? '').toLocaleLowerCase().includes(query)));
  }, [columns, data, onSearchChange, search, searchable]);

  const sortedData = useMemo(() => {
    if (!sortable || !activeSortBy || onSort) return filteredData;
    const column = columns.find((item) => item.key === activeSortBy);
    if (!column) return filteredData;
    return [...filteredData].sort((left, right) => {
      const comparison = compareValues(columnValue(column, left), columnValue(column, right));
      return activeSortDirection === 'desc' ? -comparison : comparison;
    });
  }, [activeSortBy, activeSortDirection, columns, filteredData, onSort, sortable]);

  const itemCount = totalItems ?? sortedData.length;
  const totalPages = Math.max(1, Math.ceil(itemCount / safePageSize));
  const visibleData = paginate && !onPageChange
    ? sortedData.slice((activePage - 1) * safePageSize, activePage * safePageSize)
    : sortedData;

  const setSearch = (value) => {
    if (onSearchChange) onSearchChange(value);
    else setLocalSearch(value);
    if (onPageChange) onPageChange(1);
    else setLocalPage(1);
  };

  const changePage = (nextPage) => {
    const bounded = Math.min(totalPages, Math.max(1, nextPage));
    if (onPageChange) onPageChange(bounded);
    else setLocalPage(bounded);
  };

  const toggleSort = (column) => {
    if (!sortable || !column.sortable) return;
    const direction = activeSortBy === column.key && activeSortDirection === 'asc' ? 'desc' : 'asc';
    if (onSort) onSort({ sortBy: column.key, sortDirection: direction });
    else setLocalSort({ key: column.key, direction });
  };

  const showToolbar = searchable || filters.length > 0 || toolbar;
  return (
    <div className={`min-w-0 space-y-3 ${className}`}>
      {showToolbar && <div className="flex flex-col gap-3 rounded-panel border border-line bg-white p-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {searchable && <SearchInput label={searchLabel} placeholder={searchPlaceholder} value={search} onChange={(event) => setSearch(event.target.value)} />}
          {filters.map((filter) => <Select key={filter.key} label={filter.label} value={filter.value} options={filter.options} onChange={(event) => filter.onChange?.(event.target.value)} />)}
        </div>
        {toolbar && <div className="flex shrink-0 items-center gap-2">{toolbar}</div>}
      </div>}

      <div className="overflow-hidden rounded-panel border border-line bg-white shadow-panel">
        {loading
          ? <div className="flex min-h-48 items-center justify-center"><LoadingIndicator label="Loading rows..." /></div>
          : visibleData.length === 0
            ? <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
            : <TableContainer label={caption}>
              <Table minWidth="720px">
                <caption className="sr-only">{caption}</caption>
                <thead className="bg-slate-50/80 text-[10px] font-bold uppercase tracking-[0.08em] text-muted">
                  <tr>
                    {columns.map((column) => {
                      const isSorted = activeSortBy === column.key;
                      return <th key={column.key} scope="col" aria-sort={isSorted ? (activeSortDirection === 'asc' ? 'ascending' : 'descending') : 'none'} className={`whitespace-nowrap px-4 py-3.5 ${column.headerClassName || ''}`}>
                        {sortable && column.sortable
                          ? <button type="button" onClick={() => toggleSort(column)} className="inline-flex min-h-10 items-center gap-1 rounded px-1 text-left hover:text-ink">{column.header || column.label}<Icon name={isSorted ? (activeSortDirection === 'asc' ? 'arrowUp' : 'arrowDown') : 'chevron'} size={13} className={!isSorted ? 'rotate-90 opacity-50' : ''}/></button>
                          : column.header || column.label}
                      </th>;
                    })}
                    {rowActions && <th scope="col" className="px-4 py-3.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleData.map((row, rowIndex) => <tr key={getRowId(row, rowIndex)} className="transition-colors hover:bg-slate-50/60">
                    {columns.map((column) => <td key={column.key} className={`px-4 py-3.5 text-xs text-slate-600 ${column.cellClassName || ''}`}>
                      {column.render ? column.render(columnValue(column, row), row) : String(columnValue(column, row) ?? '')}
                    </td>)}
                    {rowActions && <td className="px-4 py-3.5 text-right">{typeof rowActions === 'function' ? rowActions(row) : rowActions}</td>}
                  </tr>)}
                </tbody>
              </Table>
            </TableContainer>}
        {paginate && !loading && itemCount > 0 && <footer className="flex flex-col gap-3 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted">{itemCount} {itemCount === 1 ? 'result' : 'results'} <span className="hidden sm:inline">· Page {Math.min(activePage, totalPages)} of {totalPages}</span></p>
          <div className="flex items-center gap-2 sm:justify-end">
            <Button variant="secondary" size="sm" onClick={() => changePage(activePage - 1)} disabled={activePage <= 1} className="min-h-10 min-w-10">Previous</Button>
            <span aria-live="polite" className="min-w-20 text-center text-xs font-medium text-slate-600">{activePage} / {totalPages}</span>
            <Button variant="secondary" size="sm" onClick={() => changePage(activePage + 1)} disabled={activePage >= totalPages} className="min-h-10 min-w-10">Next</Button>
          </div>
        </footer>}
      </div>
    </div>
  );
}
