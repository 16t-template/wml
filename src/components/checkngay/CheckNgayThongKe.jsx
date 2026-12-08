import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, CalendarCheck } from 'lucide-react';
import { formatYmdToDmy } from '../../utils/dateUtils';

const norm = (v) => (v ?? '').toString().trim().toUpperCase();

function StatusBadge({ ok, link }) {
  return ok ? (
    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold whitespace-nowrap">
      Có{link ? <span className="font-mono text-emerald-600"> · {link}</span> : null}
    </span>
  ) : (
    <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-bold">Chưa thấy</span>
  );
}

/**
 * Bảng chi tiết từng mã, có lọc Tất cả / Có / Chưa thấy.
 * columns: [{ key, label, render(row), className }]
 */
function DetailTable({ side, title, icon: Icon, accent, statusLabel, items, columns, onRowClick, hover, onHover }) {
  const [filter, setFilter] = useState('');
  const co = items.filter((x) => x.ok).length;
  const chua = items.length - co;
  const shown = filter === 'co' ? items.filter((x) => x.ok) : filter === 'chua' ? items.filter((x) => !x.ok) : items;
  const scrollRef = useRef(null);
  // Dòng đang rê chuột ở bảng bên kia có cùng mã -> tô vàng dòng này
  const isLinked = (x) => !!hover && (hover.side === side ? hover.key === x.key : x.keys.some((k) => hover.keys.includes(k)));

  // Rê chuột ở bảng bên kia -> tự cuộn bảng này tới dòng trùng mã
  useEffect(() => {
    if (!hover || hover.side === side || !scrollRef.current) return;
    const box = scrollRef.current;
    const el = box.querySelector('tr[data-linked="1"]');
    if (!el) return;
    const head = box.querySelector('thead')?.offsetHeight || 0;
    const top = el.offsetTop - head;
    if (top < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: 'smooth' });
    }
  }, [hover, side]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col min-h-0 max-h-full overflow-hidden">
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${accent}`}>
            <Icon className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-xs uppercase text-slate-700">{title}</h3>
        </div>
        <div className="flex items-center gap-0.5 bg-white border border-slate-200 p-0.5 rounded-lg text-[11px] font-bold">
          {[
            ['', 'Tất cả', items.length, 'text-slate-700'],
            ['co', 'Có', co, 'text-emerald-700'],
            ['chua', 'Chưa thấy', chua, 'text-rose-600'],
          ].map(([val, label, n, color]) => (
            <button
              key={val || 'all'}
              onClick={() => setFilter(val)}
              className={`px-2 py-0.5 rounded-md ${filter === val ? 'bg-slate-100 shadow-2xs' : 'hover:bg-slate-50'} ${color}`}
            >
              {label} {n}
            </button>
          ))}
        </div>
      </div>
      <div ref={scrollRef} className="overflow-auto min-h-0 relative" onMouseLeave={() => onHover?.(null)}>
        <table className="w-full text-xs border-collapse">
          <thead className="bg-slate-100 text-slate-700 font-bold uppercase sticky top-0 z-10">
            <tr>
              <th className="px-2 py-2 w-8 text-center">#</th>
              {columns.map((c) => (
                <th key={c.key} className={`px-2 py-2 whitespace-nowrap text-left ${c.thClassName || ''}`}>
                  {c.label}
                </th>
              ))}
              <th className="px-2 py-2 text-center whitespace-nowrap">{statusLabel}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 2} className="px-3 py-8 text-center text-slate-400">
                  Không có dữ liệu
                </td>
              </tr>
            ) : (
              shown.map((x, i) => (
                <tr
                  key={x.key}
                  data-linked={isLinked(x) && hover.side !== side ? '1' : undefined}
                  onMouseEnter={() => onHover?.(x.ok ? { side, key: x.key, keys: x.keys } : null)}
                  onClick={onRowClick ? () => onRowClick(x.row) : undefined}
                  title={onRowClick ? 'Bấm để sửa dòng này' : undefined}
                  className={`${onRowClick ? 'cursor-pointer' : ''} ${
                    isLinked(x)
                      ? 'bg-amber-100 outline-2 -outline-offset-2 outline-amber-400'
                      : `hover:bg-indigo-50/60 ${x.ok ? '' : 'bg-rose-50/30'}`
                  }`}
                >
                  <td className="px-2 py-1.5 text-center text-slate-400">{i + 1}</td>
                  {columns.map((c) => (
                    <td key={c.key} className={`px-2 py-1.5 whitespace-nowrap ${c.className || ''}`}>
                      {c.render(x.row) || '-'}
                    </td>
                  ))}
                  <td className="px-2 py-1.5 text-center">
                    <StatusBadge ok={x.ok} link={x.link} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Thống kê chi tiết 2 chiều trong khoảng ngày đang lọc:
 * - Hàng hoàn: từng mã, có MVD / MVD 2 / MDH nằm trong CHECK_NGAY hay không
 * - Check ngày: từng mã, MVD trả có nằm trong Hàng hoàn hay không
 * Mã "Chưa thấy" được xếp lên đầu.
 */
export default function CheckNgayThongKe({
  checkRows,
  hhRows,
  fromDate,
  toDate,
  onEditCheckRow,
  onEditHhRow,
  searchTerm = '',
  gianFilter = '',
  khoFilter = '',
  trangThaiFilter = '',
}) {
  const isTra = (t) => ['trả', 'tra'].includes((t || '').trim().toLowerCase());
  const passHh = (r) =>
    (!gianFilter || norm(r.ma_gian) === gianFilter) &&
    (!khoFilter || norm(r.kho) === khoFilter) &&
    (!trangThaiFilter || (trangThaiFilter === 'tra' ? isTra(r.trang_thai) : !!r.trang_thai && !isTra(r.trang_thai)));
  const q = searchTerm.trim().toLowerCase();
  const matchQ = (r, fields) => !q || fields.some((f) => (r[f] || '').toString().toLowerCase().includes(q));
  const inDate = (ymd) => ymd && (!fromDate || ymd >= fromDate) && (!toDate || ymd <= toDate);

  const checkKeySet = useMemo(() => {
    const s = new Set();
    checkRows.forEach((r) => {
      if (r.mvd) s.add(norm(r.mvd));
      if (r.mdh) s.add(norm(r.mdh));
    });
    return s;
  }, [checkRows]);

  const hhKeySet = useMemo(() => {
    const s = new Set();
    hhRows.forEach((r) => {
      if (r.mvd) s.add(norm(r.mvd));
      if (r.mvd_2) s.add(norm(r.mvd_2));
    });
    return s;
  }, [hhRows]);

  // Mã CHECK_NGAY -> ID, để bảng Hàng hoàn hiện "Có · ID" nối sang đúng dòng bên Check ngày
  const ckIdByKey = useMemo(() => {
    const m = new Map();
    checkRows.forEach((r) => {
      [r.mvd, r.mdh].forEach((v) => {
        const k = norm(v);
        if (k && !m.has(k)) m.set(k, r.id);
      });
    });
    return m;
  }, [checkRows]);
  const [hover, setHover] = useState(null); // { side, key, keys[] } dòng đang rê chuột

  const sortItems = (a, b) => Number(a.ok) - Number(b.ok) || (b.row.ngay || '').localeCompare(a.row.ngay || '');

  const hhItems = useMemo(
    () =>
      hhRows
        .filter((r) => inDate(r.ngay) && passHh(r) && matchQ(r, ['mvd', 'mvd_2', 'id_dh', 'ma_gian', 'sku_ct']))
        .map((r, i) => {
          const keys = [r.mvd, r.mvd_2, r.id_dh].map(norm).filter(Boolean);
          const hit = keys.find((k) => checkKeySet.has(k));
          return { key: `hh-${r.rowIndex ?? i}`, row: r, keys, ok: !!hit, link: hit ? `ID ${ckIdByKey.get(hit)}` : '' };
        })
        .sort(sortItems),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hhRows, checkKeySet, ckIdByKey, fromDate, toDate, q, gianFilter, khoFilter, trangThaiFilter]
  );

  const ckItems = useMemo(
    () =>
      checkRows
        .filter((r) => inDate(r.ngay) && (!gianFilter || r.gian === gianFilter) && matchQ(r, ['id', 'mvd', 'mdh', 'ten_gian', 'gian']))
        .map((r) => ({
          key: `ck-${r.rowIndex}`,
          row: r,
          keys: [r.mvd, r.mdh].map(norm).filter(Boolean),
          ok: !!r.mvd && hhKeySet.has(norm(r.mvd)),
        }))
        .sort(sortItems),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [checkRows, hhKeySet, fromDate, toDate, q, gianFilter]
  );

  const mono = 'font-mono';
  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-2 gap-3 items-start content-start overflow-auto xl:overflow-hidden xl:h-full">
      <DetailTable
        side="hh"
        hover={hover}
        onHover={setHover}
        title="Hàng hoàn"
        icon={RotateCcw}
        accent="bg-blue-50 text-blue-600"
        statusLabel="Check ngày"
        items={hhItems}
        onRowClick={onEditHhRow}
        columns={[
          { key: 'ngay', label: 'Ngày nhận', render: (r) => formatYmdToDmy(r.ngay) },
          { key: 'mvd', label: 'MVD', className: `${mono} font-bold text-slate-800`, render: (r) => r.mvd },
          { key: 'ma_gian', label: 'Mã gian', className: 'font-bold', render: (r) => r.ma_gian },
          { key: 'sku_ct', label: 'SKU CT', className: `${mono} text-indigo-700`, render: (r) => r.sku_ct },
          { key: 'kho', label: 'Kho', thClassName: 'text-center', className: 'text-center font-bold', render: (r) => r.kho },
          {
            key: 'trang_thai',
            label: 'Trạng thái',
            thClassName: 'text-center',
            className: 'text-center',
            render: (r) => {
              const t = (r.trang_thai || '').toLowerCase();
              if (!t) return '';
              const isTra = t === 'trả' || t === 'tra';
              return (
                <span
                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                    isTra ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-blue-50 text-blue-700 border-blue-200'
                  }`}
                >
                  {isTra ? 'Trả' : 'Hoàn'}
                </span>
              );
            },
          },
        ]}
      />
      <DetailTable
        side="ck"
        hover={hover}
        onHover={setHover}
        title="Check ngày"
        icon={CalendarCheck}
        accent="bg-indigo-50 text-indigo-600"
        statusLabel="Hàng hoàn"
        items={ckItems}
        onRowClick={onEditCheckRow}
        columns={[
          { key: 'id', label: 'ID', className: `${mono} text-slate-500`, render: (r) => r.id },
          { key: 'ngay', label: 'Ngày', render: (r) => formatYmdToDmy(r.ngay) || r.ngayRaw },
          { key: 'mvd', label: 'MVD trả', className: `${mono} font-bold text-slate-800`, render: (r) => r.mvd },
          { key: 'mdh', label: 'MDH trả', className: `${mono} text-blue-700`, render: (r) => r.mdh },
          { key: 'ten_gian', label: 'Tên gian', render: (r) => r.ten_gian },
          { key: 'ma_gian', label: 'Mã gian', className: 'font-bold', render: (r) => r.gian },
        ]}
      />
    </div>
  );
}
