import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar } from 'lucide-react';
import { getTodayYmd, shiftDate, formatYmdToDmy } from '../../utils/dateUtils';

const WEEK_DAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const RANGE_PRESETS = [
  { label: 'Hôm nay', get: (t) => [t, t] },
  { label: 'Hôm qua', get: (t) => [shiftDate(t, -1), shiftDate(t, -1)] },
  { label: '1 tuần qua', get: (t) => [shiftDate(t, -6), t] },
  { label: '1 tháng qua', get: (t) => [shiftDate(t, -29), t] },
  { label: '3 tháng qua', get: (t) => [shiftDate(t, -89), t] },
];

const SINGLE_PRESETS = RANGE_PRESETS.slice(0, 2);

const pad = (n) => String(n).padStart(2, '0');
const ymdOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

function monthFromYmd(ymd) {
  const [y, m] = (ymd || getTodayYmd()).split('-').map(Number);
  return { y, m: m - 1 };
}

function addMonths({ y, m }, n) {
  const d = new Date(y, m + n, 1);
  return { y: d.getFullYear(), m: d.getMonth() };
}

function buildDays({ y, m }) {
  const startWeekDay = new Date(y, m, 1).getDay(); // 0 = CN
  const count = new Date(y, m + 1, 0).getDate();
  const cells = Array(startWeekDay).fill(null);
  for (let d = 1; d <= count; d++) cells.push(ymdOf(y, m, d));
  while (cells.length % 7) cells.push(null);
  return cells;
}

/**
 * Bộ chọn ngày dạng popover: cột lối tắt bên trái + lịch 2 tháng (1 tháng trên điện thoại).
 * - Chế độ khoảng: props from, to, onChange({ from, to })
 * - Chế độ 1 ngày (single): props value, onChange(ymd)
 * Ngày sau maxDate (mặc định hôm nay) bị làm mờ và không chọn được.
 */
export default function DateRangePicker({
  from,
  to,
  value,
  single = false,
  onChange,
  maxDate,
  className = '',
  triggerClassName = '',
  triggerContent,
  title = 'Chọn ngày',
}) {
  const today = getTodayYmd();
  const limit = maxDate === null ? null : (maxDate || today);
  const curFrom = single ? value : from;
  const curTo = single ? value : to;

  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState(null); // ngày bắt đầu đang chọn dở
  const [hover, setHover] = useState(null);
  const [leftMonth, setLeftMonth] = useState(() => monthFromYmd(curTo));
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640);

  const triggerRef = useRef(null);
  const popRef = useRef(null);

  useEffect(() => {
    if (open) {
      setLeftMonth(monthFromYmd(curTo));
      setAnchor(null);
      setHover(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Đặt vị trí popover theo nút bấm, giữ trong màn hình
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const mobile = window.innerWidth < 640;
      setIsMobile(mobile);
      const r = triggerRef.current?.getBoundingClientRect();
      const pop = popRef.current;
      if (!r || !pop) return;
      const w = pop.offsetWidth;
      const h = pop.offsetHeight;
      let left = Math.min(r.left, window.innerWidth - w - 8);
      left = Math.max(8, left);
      let top = r.bottom + 6;
      if (top + h > window.innerHeight - 8 && r.top - h - 6 > 8) top = r.top - h - 6;
      setPos({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, isMobile]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (popRef.current?.contains(e.target) || triggerRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const emit = (a, b) => {
    if (single) onChange?.(a);
    else onChange?.({ from: a, to: b });
    setOpen(false);
  };

  const pickDay = (day) => {
    if (single) return emit(day);
    if (!anchor) {
      setAnchor(day);
      return;
    }
    const [a, b] = day < anchor ? [day, anchor] : [anchor, day];
    emit(a, b);
  };

  // Khoảng đang hiển thị: đang chọn dở thì theo anchor + chuột, ngược lại theo giá trị hiện tại
  let rangeA = curFrom;
  let rangeB = curTo;
  if (anchor) {
    const other = hover || anchor;
    [rangeA, rangeB] = other < anchor ? [other, anchor] : [anchor, other];
  }

  const renderMonth = (month, side) => {
    const days = buildDays(month);
    const navBtn = 'w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 text-sm';
    const showLeftNav = side === 'left' || side === 'only';
    const showRightNav = side === 'right' || side === 'only';
    return (
      <div className="w-[238px] shrink-0">
        <div className="flex items-center justify-between h-9 px-1 border-b border-slate-100">
          <div className="flex w-12">
            {showLeftNav && (
              <>
                <button type="button" className={navBtn} title="Lùi 1 năm" onClick={() => setLeftMonth((p) => addMonths(p, -12))}>«</button>
                <button type="button" className={navBtn} title="Lùi 1 tháng" onClick={() => setLeftMonth((p) => addMonths(p, -1))}>‹</button>
              </>
            )}
          </div>
          <span className="text-[13px] font-semibold text-slate-700">
            Tháng {month.m + 1} {month.y}
          </span>
          <div className="flex w-12 justify-end">
            {showRightNav && (
              <>
                <button type="button" className={navBtn} title="Tiến 1 tháng" onClick={() => setLeftMonth((p) => addMonths(p, 1))}>›</button>
                <button type="button" className={navBtn} title="Tiến 1 năm" onClick={() => setLeftMonth((p) => addMonths(p, 12))}>»</button>
              </>
            )}
          </div>
        </div>
        <div className="grid grid-cols-7 text-center text-[12px] text-slate-500 pt-2 pb-1">
          {WEEK_DAYS.map((d) => <span key={d}>{d}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-y-0.5 text-center text-[12.5px]" onMouseLeave={() => setHover(null)}>
          {days.map((day, i) => {
            if (!day) return <span key={i} className="h-8" />;
            const disabled = limit && day > limit;
            const isEdge = day === rangeA || day === rangeB;
            const inRange = rangeA && rangeB && day > rangeA && day < rangeB;
            let cls = 'text-slate-700 hover:bg-blue-50';
            if (disabled) cls = 'text-slate-300 cursor-not-allowed';
            else if (isEdge) cls = 'bg-blue-600 text-white font-bold';
            else if (inRange) cls = 'bg-blue-50 text-blue-700';
            if (!disabled && !isEdge && day === today) cls += ' !text-red-500 font-bold';
            return (
              <button
                key={i}
                type="button"
                disabled={disabled}
                onClick={() => pickDay(day)}
                onMouseEnter={() => anchor && setHover(day)}
                className={`h-8 mx-0.5 rounded-md transition-colors ${cls}`}
              >
                {Number(day.slice(-2))}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const presets = single ? SINGLE_PRESETS : RANGE_PRESETS;
  const defaultLabel = single
    ? formatYmdToDmy(curFrom) || 'Chọn ngày'
    : `${formatYmdToDmy(curFrom) || '...'} → ${formatYmdToDmy(curTo) || '...'}`;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        title={title}
        onClick={() => setOpen((o) => !o)}
        className={
          triggerClassName ||
          `flex items-center gap-1.5 px-2 h-7 rounded-md text-xs font-bold text-slate-800 hover:bg-white transition-colors whitespace-nowrap ${className}`
        }
      >
        {triggerContent ?? (
          <>
            <span>{defaultLabel}</span>
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
          </>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            style={{ top: pos.top, left: pos.left }}
            className={`fixed z-[9999] bg-white rounded-lg border border-slate-200 shadow-2xl flex ${isMobile ? 'flex-col' : 'flex-row'}`}
          >
            <div
              className={
                isMobile
                  ? 'flex flex-wrap gap-1 p-2 border-b border-slate-100'
                  : 'flex flex-col py-2 w-[100px] border-r border-slate-100'
              }
            >
              {presets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    const [a, b] = p.get(today);
                    emit(a, b);
                  }}
                  className={
                    isMobile
                      ? 'px-2 py-1 rounded-md text-xs text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-600'
                      : 'text-left px-3 py-1.5 text-[13px] text-slate-700 hover:bg-blue-50 hover:text-blue-600'
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex gap-4 p-2">
              {isMobile ? (
                renderMonth(leftMonth, 'only')
              ) : (
                <>
                  {renderMonth(leftMonth, 'left')}
                  {renderMonth(addMonths(leftMonth, 1), 'right')}
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
