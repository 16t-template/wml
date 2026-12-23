import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bookmark, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

/*
 * Lưu bộ lọc theo tên, bấm lại để áp dụng. Lưu trên trình duyệt đang dùng (localStorage).
 * fields: [{ key, value, set, empty = '', label, minor }]
 *  - empty: giá trị khi không lọc
 *  - label(v): chữ hiện trong tên tự đặt (mặc định là chính giá trị)
 *  - minor: được lưu theo nhưng không tính khi so sánh (vd cách gom nhóm)
 * Không đưa ngày vào fields: áp dụng bộ lọc đã lưu thì vẫn giữ ngày đang xem.
 */
const emptyOf = (f) => f.empty ?? '';
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameKind = (a, b) => typeof a === typeof b && Array.isArray(a) === Array.isArray(b);
const same = (fields, a, b) => fields.every((f) => f.minor || eq(a[f.key], b[f.key]));

const pick = (fields, src) =>
  Object.fromEntries(fields.map((f) => [f.key, sameKind(src?.[f.key], emptyOf(f)) ? src[f.key] : emptyOf(f)]));

const describe = (fields, values) =>
  fields
    .filter((f) => !f.minor && !eq(values[f.key], emptyOf(f)))
    .map((f) => (f.label ? f.label(values[f.key]) : [].concat(values[f.key]).join(', ')))
    .filter(Boolean)
    .join(' · ');

const load = (storageKey) => {
  try {
    const list = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(list) ? list.filter((x) => x?.name && x.filters) : [];
  } catch {
    return [];
  }
};

/** Danh sách bộ lọc đã lưu + ô đặt tên, đặt thẳng trong khung lọc. */
export default function SavedFilters({ storageKey, fields, onApply, hint }) {
  const { showToast } = useToast();
  const [saved, setSaved] = useState(() => load(storageKey));
  const [name, setName] = useState('');

  const empty = Object.fromEntries(fields.map((f) => [f.key, emptyOf(f)]));
  const current = Object.fromEntries(fields.map((f) => [f.key, f.value]));
  const autoName = describe(fields, current);
  const isEmpty = same(fields, current, empty);
  const items = saved.map((s) => ({ name: String(s.name), filters: pick(fields, s.filters) }));

  const persist = (list) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(list));
    } catch {
      showToast('Trình duyệt không cho lưu bộ lọc', 'error');
      return false;
    }
    setSaved(list);
    return true;
  };

  const apply = (values) => {
    fields.forEach((f) => f.set(values[f.key]));
    onApply?.();
  };

  const handleSave = (e) => {
    e.preventDefault();
    const finalName = name.trim() || autoName;
    const existed = items.some((s) => s.name === finalName);
    if (existed && !window.confirm(`Đã có bộ lọc "${finalName}". Ghi đè?`)) return;
    const item = { name: finalName, filters: current };
    if (persist(existed ? items.map((s) => (s.name === finalName ? item : s)) : [...items, item])) {
      setName('');
      showToast(`Đã lưu bộ lọc "${finalName}"`, 'success');
    }
  };

  const handleRemove = (s) => {
    if (window.confirm(`Xóa bộ lọc đã lưu "${s.name}"?`)) persist(items.filter((x) => x.name !== s.name));
  };

  if (isEmpty && items.length === 0) return hint ? <p className="text-xs text-slate-500">{hint}</p> : null;

  return (
    <div className="space-y-2">
      <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wide">Bộ lọc đã lưu</label>
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
          {items.map((s) => {
            const active = !isEmpty && same(fields, s.filters, current);
            return (
              <span
                key={s.name}
                className={`flex items-center max-w-full rounded-lg border text-[11px] ${
                  active ? 'bg-blue-50 border-blue-300 text-blue-700 font-bold' : 'bg-white border-slate-200 text-slate-600 font-medium'
                }`}
              >
                <button
                  type="button"
                  onClick={() => apply(active ? empty : s.filters)}
                  className="pl-2 py-1.5 truncate"
                  title={active ? 'Bấm để bỏ bộ lọc này' : describe(fields, s.filters)}
                >
                  {s.name}
                </button>
                <button type="button" onClick={() => handleRemove(s)} className="px-1.5 py-1.5 text-slate-400 hover:text-rose-600" title="Xóa bộ lọc đã lưu">
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}
      {!isEmpty && !items.some((s) => same(fields, s.filters, current)) && (
        <form onSubmit={handleSave} className="flex gap-1.5">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            autoComplete="off"
            placeholder={`Tên: ${autoName}`}
            className="flex-1 min-w-0 h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20"
          />
          <button type="submit" className="h-8 px-3 shrink-0 flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold">
            <Bookmark className="w-3.5 h-3.5" />
            Lưu bộ lọc
          </button>
        </form>
      )}
    </div>
  );
}

/** Nút "Đã lưu" cạnh nút Bỏ lọc, bấm mở khung bộ lọc đã lưu. */
export function SavedFiltersButton(props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btnRef = useRef(null);
  const popRef = useRef(null);

  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const r = btnRef.current?.getBoundingClientRect();
      const w = popRef.current?.offsetWidth;
      if (!r || !w) return;
      setPos({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!popRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title="Lưu bộ lọc đang chọn / dùng lại bộ lọc đã lưu"
        className={`h-8 px-2.5 shrink-0 flex items-center gap-1.5 rounded-lg border text-xs font-bold transition-colors ${
          open ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700'
        }`}
      >
        <Bookmark className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Đã lưu</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 60 }}
            className="w-80 max-w-[calc(100vw-16px)] p-3 bg-white border border-slate-200 rounded-xl shadow-xl"
          >
            <SavedFilters {...props} hint="Chưa có bộ lọc nào. Chọn lọc trên trang trước, rồi mở lại đây để lưu." />
          </div>,
          document.body
        )}
    </>
  );
}
