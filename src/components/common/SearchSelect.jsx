import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

/**
 * Ô chọn có gõ tìm: gõ vài chữ -> hiện gợi ý, Enter / bấm để chọn.
 * Dùng thay <select> "Tất cả gian hàng".
 *  - options: ['CGV', 'BST'] hoặc [{ value: 'CGV', label: 'CGV (12)' }]
 *  - value '' = tất cả
 */
export default function SearchSelect({
  value = '',
  onChange,
  options = [],
  placeholder = 'Tất cả gian hàng',
  allLabel,
  className = '',
  inputClassName = '',
  title,
}) {
  const opts = useMemo(
    () => options.map((o) => (typeof o === 'object' ? { value: String(o.value), label: String(o.label ?? o.value) } : { value: String(o), label: String(o) })),
    [options]
  );
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const boxRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const selectedLabel = opts.find((o) => o.value === value)?.label || value;

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return opts;
    const starts = [];
    const contains = [];
    opts.forEach((o) => {
      const v = o.value.toLowerCase();
      const l = o.label.toLowerCase();
      if (v.startsWith(q) || l.startsWith(q)) starts.push(o);
      else if (v.includes(q) || l.includes(q)) contains.push(o);
    });
    return [...starts, ...contains]; // khớp đầu chữ lên trước
  }, [opts, q]);

  // Danh sách hiển thị: dòng "Tất cả" ở đầu khi chưa gõ gì
  const items = q ? filtered : [{ value: '', label: allLabel || placeholder }, ...filtered];

  useEffect(() => {
    setActive(0);
  }, [query, open]);

  // Bấm ra ngoài thì đóng
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => {
    const el = listRef.current?.children[active];
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const pick = (v) => {
    onChange?.(v);
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && items[active]) pick(items[active].value);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
      inputRef.current?.blur();
    }
  };

  return (
    <div ref={boxRef} className={`relative ${className}`} title={title}>
      <input
        ref={inputRef}
        value={open ? query : selectedLabel}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={open && value ? selectedLabel : placeholder}
        autoComplete="off"
        spellCheck="false"
        className={`w-full h-8 pl-2.5 pr-12 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20 ${
          value ? 'text-blue-700' : ''
        } ${inputClassName}`}
      />
      <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center">
        {value && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick('')}
            className="p-0.5 text-slate-400 hover:text-rose-600"
            title="Bỏ chọn - tất cả"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <ChevronDown
          className="w-3.5 h-3.5 text-slate-400 mx-0.5 cursor-pointer"
          onMouseDown={(e) => {
            e.preventDefault();
            if (open) {
              setOpen(false);
              setQuery('');
            } else inputRef.current?.focus();
          }}
        />
      </div>
      {open && (
        <ul
          ref={listRef}
          className="absolute z-50 left-0 mt-1 min-w-full w-max max-w-[18rem] max-h-64 overflow-auto bg-white border border-slate-200 rounded-lg shadow-lg py-1 text-xs"
        >
          {items.length === 0 ? (
            <li className="px-3 py-2 text-slate-400">Không có gợi ý</li>
          ) : (
            items.map((o, i) => (
              <li
                key={o.value || '__all'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(o.value)}
                onMouseEnter={() => setActive(i)}
                className={`px-3 py-1.5 cursor-pointer whitespace-nowrap ${i === active ? 'bg-blue-50 text-blue-700' : 'text-slate-700'} ${
                  o.value === value ? 'font-bold' : ''
                } ${o.value === '' ? 'text-slate-500 italic' : ''}`}
              >
                {o.label}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
