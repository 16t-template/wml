import React, { useMemo } from 'react';
import { RotateCcw, CalendarCheck } from 'lucide-react';

const norm = (v) => (v ?? '').toString().trim().toUpperCase();

// Mã gian của dòng Check ngày: ưu tiên cột mã gian, nếu trống lấy mã trong ngoặc của tên gian "Best Buy (CGV)"
export function gianOfCheckRow(r) {
  const mg = norm(r.ma_gian);
  if (mg && mg !== '-') return mg;
  const m = (r.ten_gian || '').match(/\(([A-Za-z0-9]{2,6})\)\s*$/);
  return m ? m[1].toUpperCase() : '';
}

function buildStats(list, gianOf, isMatched) {
  const map = new Map();
  list.forEach((r) => {
    const g = gianOf(r) || '(Trống)';
    const s = map.get(g) || { gian: g, tong: 0, co: 0 };
    s.tong++;
    if (isMatched(r)) s.co++;
    map.set(g, s);
  });
  const rows = [...map.values()]
    .map((s) => ({ ...s, chua: s.tong - s.co }))
    .sort((a, b) => b.chua - a.chua || b.tong - a.tong || a.gian.localeCompare(b.gian));
  const total = rows.reduce((t, s) => ({ tong: t.tong + s.tong, co: t.co + s.co, chua: t.chua + s.chua }), { tong: 0, co: 0, chua: 0 });
  return { rows, total };
}

function StatTable({ title, icon: Icon, accent, matchLabel, stats }) {
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col min-h-0 overflow-hidden">
      <div className="px-3 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${accent}`}>
            <Icon className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-xs uppercase text-slate-700">{title}</h3>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-bold">
          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">Tổng {stats.total.tong}</span>
          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">Có {stats.total.co}</span>
          <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-600">Chưa thấy {stats.total.chua}</span>
        </div>
      </div>
      <div className="overflow-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-slate-100 text-slate-700 font-bold uppercase sticky top-0">
            <tr>
              <th className="px-3 py-2 text-left">Mã gian</th>
              <th className="px-3 py-2 text-right">Tổng</th>
              <th className="px-3 py-2 text-right">{matchLabel}</th>
              <th className="px-3 py-2 text-right">Chưa thấy</th>
              <th className="px-3 py-2 text-left w-40">Tỷ lệ khớp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {stats.rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                  Không có dữ liệu trong khoảng ngày đã chọn
                </td>
              </tr>
            ) : (
              stats.rows.map((s) => {
                const p = pct(s.co, s.tong);
                return (
                  <tr key={s.gian} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-bold text-slate-800">{s.gian}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{s.tong}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 font-bold">{s.co}</td>
                    <td className={`px-3 py-2 text-right font-mono tabular-nums font-bold ${s.chua ? 'text-rose-600' : 'text-slate-400'}`}>
                      {s.chua}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${p}%` }} />
                        </div>
                        <span className="w-9 text-right font-mono tabular-nums text-slate-600">{p}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {stats.rows.length > 0 && (
            <tfoot className="bg-slate-50 font-bold text-slate-800 border-t border-slate-200">
              <tr>
                <td className="px-3 py-2">Tổng</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{stats.total.tong}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700">{stats.total.co}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-600">{stats.total.chua}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                  {pct(stats.total.co, stats.total.tong)}%
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

/**
 * Thống kê đối chiếu 2 chiều trong khoảng ngày đang lọc, theo mã gian:
 * - Hàng hoàn: dòng nào có MVD / MVD 2 / MDH nằm trong CHECK_NGAY
 * - Check ngày: dòng nào có MVD trả nằm trong Hàng hoàn
 */
export default function CheckNgayThongKe({ checkRows, hhRows, fromDate, toDate }) {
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

  const hhStats = useMemo(
    () =>
      buildStats(
        hhRows.filter((r) => inDate(r.ngay)),
        (r) => norm(r.ma_gian),
        (r) => [r.mvd, r.mvd_2, r.id_dh].some((v) => v && checkKeySet.has(norm(v)))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hhRows, checkKeySet, fromDate, toDate]
  );

  const ckStats = useMemo(
    () =>
      buildStats(
        checkRows.filter((r) => inDate(r.ngay)),
        gianOfCheckRow,
        (r) => !!r.mvd && hhKeySet.has(norm(r.mvd))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [checkRows, hhKeySet, fromDate, toDate]
  );

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-2 gap-3 overflow-auto items-start content-start">
      <StatTable
        title="Hàng hoàn"
        icon={RotateCcw}
        accent="bg-blue-50 text-blue-600"
        matchLabel="Có trong Check ngày"
        stats={hhStats}
      />
      <StatTable
        title="Check ngày"
        icon={CalendarCheck}
        accent="bg-indigo-50 text-indigo-600"
        matchLabel="Có trong Hàng hoàn"
        stats={ckStats}
      />
    </div>
  );
}
