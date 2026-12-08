import React, { useState, useEffect, useMemo, useCallback } from 'react';
import DateRangePicker from '../components/common/DateRangePicker';
import Pagination from '../components/common/Pagination';
import FooterPortal from '../components/common/FooterPortal';
import { useToast } from '../context/ToastContext';
import { CONFIG } from '../config/config';
import { fetchSheetData } from '../services/googleSheetsApi';
import { exportToExcel } from '../services/excelExport';
import { toYMD, parseDmyToYmd, formatYmdToDmy, shiftDate } from '../utils/dateUtils';
import { Search, RotateCw, ChevronLeft, ChevronRight, Download, CalendarCheck } from 'lucide-react';

// Sheet CHECK_NGAY: id | ngày | mvd trả | mdh trả | ten gian | mã gian
const normalizeDate = (val) => toYMD(val) || parseDmyToYmd(val) || '';
const normMvd = (v) => (v ?? '').toString().trim().toUpperCase();

export default function CheckNgayPage() {
  const { showToast } = useToast();
  const todayStr = toYMD(new Date());

  const [rows, setRows] = useState([]);
  const [hhMvdSet, setHhMvdSet] = useState(() => new Set());
  const [statusFilter, setStatusFilter] = useState(''); // '' | 'co' | 'chua'
  const [loading, setLoading] = useState(false);
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [maGianFilter, setMaGianFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [data, hhRows] = await Promise.all([
        fetchSheetData(`${CONFIG.checkNgaySheetName}!A:F`, null, true),
        fetchSheetData(`${CONFIG.hhbhSheetName}!A:D`, null, true),
      ]);

      // MVD đã có trong Hàng hoàn (cột C: mvd, cột D: mvd 2)
      const mvdSet = new Set();
      (hhRows || []).slice(1).forEach((r) => {
        [r[2], r[3]].forEach((v) => {
          const k = normMvd(v);
          if (k) mvdSet.add(k);
        });
      });
      setHhMvdSet(mvdSet);

      if (!data || data.length <= 1) {
        setRows([]);
        return;
      }
      const headers = data[0].map((h) => (h || '').toString().trim().toLowerCase());
      const col = (names, fallback) => {
        const idx = headers.findIndex((h) => names.includes(h));
        return idx >= 0 ? idx : fallback;
      };
      const iId = col(['id'], 0);
      const iNgay = col(['ngày', 'ngay', 'date'], 1);
      const iMvd = col(['mvd trả', 'mvd tra', 'mvd_tra', 'mvd'], 2);
      const iMdh = col(['mdh trả', 'mdh tra', 'mdh_tra', 'mdh'], 3);
      const iTenGian = col(['ten gian', 'tên gian', 'ten_gian'], 4);
      const iMaGian = col(['mã gian', 'ma gian', 'ma_gian'], 5);

      const parsed = data
        .slice(1)
        .map((r, idx) => {
          const ngayRaw = (r[iNgay] ?? '').toString().trim();
          return {
            rowIndex: idx + 2,
            id: (r[iId] ?? '').toString().trim(),
            ngayRaw,
            ngay: normalizeDate(ngayRaw),
            mvd: (r[iMvd] ?? '').toString().trim(),
            mdh: (r[iMdh] ?? '').toString().trim(),
            ten_gian: (r[iTenGian] ?? '').toString().trim(),
            ma_gian: (r[iMaGian] ?? '').toString().trim(),
          };
        })
        .filter((r) => r.id || r.mvd || r.ngayRaw);
      setRows(parsed);
    } catch (err) {
      console.error('Load CHECK_NGAY error:', err);
      showToast('Lỗi tải dữ liệu Check ngày: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReload = () => {
    setFromDate(todayStr);
    setToDate(todayStr);
    setCurrentPage(1);
    loadData();
  };

  // Dữ liệu trong khoảng ngày (dùng cho danh sách mã gian)
  const inRange = useMemo(
    () =>
      rows.filter((r) => {
        if (fromDate && (!r.ngay || r.ngay < fromDate)) return false;
        if (toDate && (!r.ngay || r.ngay > toDate)) return false;
        return true;
      }),
    [rows, fromDate, toDate]
  );

  const maGianOptions = useMemo(() => {
    const map = new Map();
    inRange.forEach((r) => {
      if (!r.ma_gian) return;
      map.set(r.ma_gian, (map.get(r.ma_gian) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [inRange]);

  // Cột ảo Trạng thái: MVD trả đã có trong Hàng hoàn → "Có", chưa có → "Chưa thấy"
  const statusOf = useCallback((r) => (r.mvd && hhMvdSet.has(normMvd(r.mvd)) ? 'co' : 'chua'), [hhMvdSet]);

  const statusCounts = useMemo(() => {
    let co = 0;
    inRange.forEach((r) => {
      if (maGianFilter && r.ma_gian !== maGianFilter) return;
      if (statusOf(r) === 'co') co++;
    });
    const all = maGianFilter ? inRange.filter((r) => r.ma_gian === maGianFilter).length : inRange.length;
    return { co, chua: all - co };
  }, [inRange, maGianFilter, statusOf]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return inRange
      .filter((r) => {
        if (maGianFilter && r.ma_gian !== maGianFilter) return false;
        if (statusFilter && statusOf(r) !== statusFilter) return false;
        if (!q) return true;
        return [r.id, r.mvd, r.mdh, r.ten_gian, r.ma_gian].some((v) => v.toLowerCase().includes(q));
      })
      .sort((a, b) => (b.ngay || '').localeCompare(a.ngay || '') || b.rowIndex - a.rowIndex);
  }, [inRange, maGianFilter, searchTerm, statusFilter, statusOf]);

  // MVD xuất hiện nhiều lần trong toàn bộ sheet
  const mvdCount = useMemo(() => {
    const m = new Map();
    rows.forEach((r) => {
      if (r.mvd) m.set(r.mvd, (m.get(r.mvd) || 0) + 1);
    });
    return m;
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(currentPage, totalPages);
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleExport = () => {
    if (filtered.length === 0) {
      showToast('Không có dữ liệu để xuất!', 'warning');
      return;
    }
    const headers = ['ID', 'Ngày', 'MVD trả', 'MDH trả', 'Tên gian', 'Mã gian', 'Trạng thái'];
    const data = filtered.map((r) => [
      r.id,
      formatYmdToDmy(r.ngay) || r.ngayRaw,
      r.mvd,
      r.mdh,
      r.ten_gian,
      r.ma_gian,
      statusOf(r) === 'co' ? 'Có' : 'Chưa thấy',
    ]);
    exportToExcel(`Check_ngay_${fromDate}_${toDate}`, 'CHECK_NGAY', headers, data);
  };

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      {/* Bộ lọc */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 mr-1">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <h2 className="font-bold text-slate-800 text-sm">Check ngày</h2>
        </div>

        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Tìm ID, MVD trả, MDH trả, tên gian, mã gian..."
            className="w-full h-8 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>

        <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-0.5">
          <button
            onClick={() => {
              setFromDate((p) => shiftDate(p, -1));
              setToDate((p) => shiftDate(p, -1));
              setCurrentPage(1);
            }}
            className="p-1 hover:bg-white rounded text-slate-600"
            title="Lùi 1 ngày"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <DateRangePicker
            from={fromDate}
            to={toDate}
            onChange={({ from, to }) => {
              setFromDate(from);
              setToDate(to);
              setCurrentPage(1);
            }}
          />
          <button
            onClick={() => {
              setFromDate((p) => shiftDate(p, 1));
              setToDate((p) => shiftDate(p, 1));
              setCurrentPage(1);
            }}
            className="p-1 hover:bg-white rounded text-slate-600"
            title="Tiến 1 ngày"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <select
          value={maGianFilter}
          onChange={(e) => {
            setMaGianFilter(e.target.value);
            setCurrentPage(1);
          }}
          className="h-8 px-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none"
        >
          <option value="">Tất cả mã gian</option>
          {maGianOptions.map(([mg, n]) => (
            <option key={mg} value={mg}>
              {mg} ({n})
            </option>
          ))}
        </select>

        <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg text-xs font-bold">
          {[
            ['', 'Tất cả', statusCounts.co + statusCounts.chua],
            ['co', 'Có', statusCounts.co],
            ['chua', 'Chưa thấy', statusCounts.chua],
          ].map(([val, label, n]) => (
            <button
              key={val || 'all'}
              onClick={() => {
                setStatusFilter(val);
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                statusFilter === val ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {label} <span className="font-mono">{n.toLocaleString('vi-VN')}</span>
            </button>
          ))}
        </div>

        <div className="h-8 px-3 flex items-center gap-1 bg-indigo-50 border border-indigo-100 rounded-lg text-xs font-bold text-indigo-700">
          Số dòng: {filtered.length.toLocaleString('vi-VN')}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={handleReload}
            disabled={loading}
            title="Tải lại (về hôm nay)"
            className="h-8 w-8 flex items-center justify-center bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={handleExport}
            className="h-8 px-3 flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Excel
          </button>
        </div>
      </div>

      {/* Bảng */}
      <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-100 text-slate-700 font-bold uppercase sticky top-0 z-10">
            <tr>
              <th className="px-3 py-2.5 w-12 text-center">#</th>
              <th className="px-3 py-2.5 whitespace-nowrap">ID</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Ngày</th>
              <th className="px-3 py-2.5 whitespace-nowrap">MVD trả</th>
              <th className="px-3 py-2.5 whitespace-nowrap">MDH trả</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Tên gian</th>
              <th className="px-3 py-2.5 whitespace-nowrap text-center">Mã gian</th>
              <th className="px-3 py-2.5 whitespace-nowrap text-center">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-slate-400">
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-slate-400">
                  Không có dữ liệu trong khoảng ngày đã chọn
                </td>
              </tr>
            ) : (
              pageRows.map((r, i) => {
                const dup = r.mvd && mvdCount.get(r.mvd) > 1;
                return (
                  <tr key={r.rowIndex} className="hover:bg-slate-50">
                    <td className="px-3 py-2 text-center text-slate-400">{(page - 1) * pageSize + i + 1}</td>
                    <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">{r.id || '-'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatYmdToDmy(r.ngay) || r.ngayRaw || '-'}</td>
                    <td className="px-3 py-2 font-mono font-bold text-slate-800 whitespace-nowrap">
                      {r.mvd || '-'}
                      {dup && (
                        <span
                          className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-bold"
                          title="MVD này xuất hiện nhiều lần trong sheet CHECK_NGAY"
                        >
                          Trùng {mvdCount.get(r.mvd)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-blue-700 whitespace-nowrap">{r.mdh || '-'}</td>
                    <td className="px-3 py-2 text-slate-700">{r.ten_gian || '-'}</td>
                    <td className="px-3 py-2 text-center font-bold text-slate-800">{r.ma_gian || '-'}</td>
                    <td className="px-3 py-2 text-center whitespace-nowrap">
                      {statusOf(r) === 'co' ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">Có</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-bold">Chưa thấy</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <FooterPortal>
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalRows={filtered.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setCurrentPage(1);
          }}
        />
      </FooterPortal>
    </div>
  );
}
