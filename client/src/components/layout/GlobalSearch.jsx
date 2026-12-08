import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { searchWorkspace } from '../../services/searchService.js';
import { Icon } from '../ui/Icon.jsx';

const sections = [
  { key: 'employees', title: 'Employees', icon: 'users' },
  { key: 'expenses', title: 'Expenses', icon: 'receipt' },
  { key: 'reports', title: 'Reports', icon: 'chart' }
];
const minimumQueryLength = 2;

export function GlobalSearch({ userKey }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isCompact, setIsCompact] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const requestRef = useRef(0);
  const navigate = useNavigate();
  const location = useLocation();
  const normalizedQuery = query.trim();
  const flatResults = useMemo(() => sections.flatMap((section) =>
    (results?.groups?.[section.key]?.items || []).map((item) => ({ ...item, section: section.key }))
  ), [results]);
  const hasResults = flatResults.length > 0;

  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const update = () => setIsCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const clear = useCallback(() => {
    requestRef.current += 1;
    setQuery('');
    setResults(null);
    setError('');
    setLoading(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }, []);

  const close = useCallback(() => {
    requestRef.current += 1;
    setOpen(false);
    setLoading(false);
    setActiveIndex(-1);
  }, []);

  useEffect(() => {
    if (!open || normalizedQuery.length < minimumQueryLength) {
      setResults(null);
      setError('');
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    const timer = window.setTimeout(async () => {
      try {
        const response = await searchWorkspace({ q: normalizedQuery, types: 'employees,expenses,reports', limit: 5 }, { signal: controller.signal });
        if (requestRef.current === requestId) setResults(response);
      } catch (requestError) {
        if (controller.signal.aborted || requestError.code === 'ERR_CANCELED') return;
        if (requestRef.current === requestId) {
          setResults(null);
          setError(requestError.apiError?.message || requestError.message || 'Search could not be completed. Try again.');
        }
      } finally {
        if (requestRef.current === requestId) setLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalizedQuery, open]);

  useEffect(() => {
    setQuery('');
    setResults(null);
    setError('');
    setOpen(false);
    setActiveIndex(-1);
  }, [userKey]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) close();
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  useEffect(() => {
    const onShortcut = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
        window.setTimeout(() => inputRef.current?.focus(), 0);
      }
    };
    document.addEventListener('keydown', onShortcut);
    return () => document.removeEventListener('keydown', onShortcut);
  }, []);

  useEffect(() => {
    close();
  }, [location.pathname, location.search, close]);

  const selectResult = (item) => {
    if (!item.href?.startsWith('/') || item.href.startsWith('//')) return;
    close();
    setQuery('');
    setResults(null);
    navigate(item.href);
  };

  const onInputKeyDown = (event) => {
    if (event.key === 'ArrowDown' && flatResults.length) {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % flatResults.length);
    } else if (event.key === 'ArrowUp' && flatResults.length) {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? flatResults.length - 1 : index - 1));
    } else if (event.key === 'Enter' && activeIndex >= 0 && flatResults[activeIndex]) {
      event.preventDefault();
      selectResult(flatResults[activeIndex]);
    }
  };

  return (
    <div ref={rootRef} className="relative w-10 shrink-0 sm:w-52 md:w-60">
      {!isCompact && <div className="flex h-10 items-center gap-2 rounded-xl border border-line bg-slate-50/70 px-3 text-muted">
        <Icon name="search" size={17}/>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-label="Search workspace"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="global-search-results"
          aria-activedescendant={activeIndex >= 0 ? `global-search-option-${activeIndex}` : undefined}
          placeholder="Search workspace"
          value={query}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); setActiveIndex(-1); }}
          onKeyDown={onInputKeyDown}
          className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-muted"
        />
        {query
          ? <button type="button" onClick={clear} aria-label="Clear search" className="grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-white hover:text-ink"><Icon name="close" size={14}/></button>
          : <kbd className="hidden shrink-0 rounded border border-line bg-white px-1.5 py-0.5 text-[9px] md:inline">⌘ K</kbd>}
      </div>}

      {isCompact && <button type="button" aria-label="Open workspace search" aria-expanded={open} aria-controls="global-search-panel" onClick={() => { setOpen(true); window.setTimeout(() => inputRef.current?.focus(), 0); }} className="grid size-10 place-items-center rounded-xl border border-line text-slate-600 hover:bg-slate-50">
        <Icon name="search" size={18}/>
      </button>}

      {open && <div id="global-search-panel" role="dialog" aria-label="Workspace search" className="absolute right-0 top-12 z-50 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-line bg-white shadow-xl sm:w-[min(28rem,calc(100vw-2rem))]">
        {isCompact && <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
          <Icon name="search" size={17} className="shrink-0 text-muted"/>
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-label="Search workspace"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls="global-search-results"
            aria-activedescendant={activeIndex >= 0 ? `global-search-option-${activeIndex}` : undefined}
            placeholder="Search workspace"
            value={query}
            autoFocus
            onChange={(event) => { setQuery(event.target.value); setActiveIndex(-1); }}
            onKeyDown={onInputKeyDown}
            className="min-w-0 flex-1 bg-transparent py-1 text-sm text-ink outline-none placeholder:text-muted"
          />
          {query && <button type="button" onClick={clear} aria-label="Clear search" className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-slate-100"><Icon name="close" size={15}/></button>}
        </div>}
        {!normalizedQuery && <p className="px-4 py-5 text-center text-xs text-muted">Search employees, expenses, and reports.</p>}
        {normalizedQuery.length === 1 && <p className="px-4 py-5 text-center text-xs text-muted">Type at least 2 characters to search.</p>}
        {loading && <div role="status" className="flex items-center gap-2 px-4 py-5 text-xs text-muted"><span className="size-4 animate-spin rounded-full border-2 border-slate-200 border-t-brand-600"/>Searching…</div>}
        {!loading && error && <div role="alert" className="px-4 py-5 text-center text-xs text-danger">{error}</div>}
        {!loading && !error && normalizedQuery.length >= minimumQueryLength && results && !hasResults && <p className="px-4 py-7 text-center text-sm font-medium text-ink">No results found for “{normalizedQuery}”.<span className="mt-1 block text-xs font-normal text-muted">Try a different name, expense title, vendor, or report.</span></p>}
        {!loading && !error && hasResults && <div id="global-search-results" role="listbox" aria-label="Search results" className="max-h-[min(65vh,28rem)] overflow-y-auto py-1">
          {sections.map((section) => {
            const group = results.groups?.[section.key];
            if (!group?.items?.length) return null;
            return <section key={section.key} role="group" aria-label={section.title}>
              <h2 className="px-4 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{section.title}</h2>
              <ul>
                {group.items.map((item) => {
                  const index = flatResults.findIndex((result) => result.type === item.type && result.id === item.id);
                  return <li key={`${item.type}-${item.id}`}>
                    <button
                      id={`global-search-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={index === activeIndex}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectResult(item)}
                      className={`flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors ${index === activeIndex ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                    >
                      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600"><Icon name={section.icon} size={16}/></span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-ink">{item.title}</span><span className="mt-1 block truncate text-[11px] text-muted">{item.description}</span></span>
                      <Icon name="arrowUp" size={14} className="mt-1 shrink-0 rotate-45 text-slate-300"/>
                    </button>
                  </li>;
                })}
              </ul>
              {group.hasMore && <p className="px-4 pb-2 text-[10px] text-muted">More {section.title.toLowerCase()} matches available.</p>}
            </section>;
          })}
        </div>}
        {!loading && !error && normalizedQuery.length >= minimumQueryLength && !results && <p className="px-4 py-5 text-center text-xs text-muted">Search employees, expenses, and reports.</p>}
      </div>}
    </div>
  );
}
