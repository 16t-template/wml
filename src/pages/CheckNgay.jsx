import React, { useState, useEffect, useMemo, useCallback } from 'react';
import DateRangePicker from '../components/common/DateRangePicker';
import Pagination from '../components/common/Pagination';
import FooterPortal from '../components/common/FooterPortal';
import { useToast } from '../context/ToastContext';
import { CONFIG } from '../config/config';
import { fetchSheetData, appendSheetData } from '../services/googleSheetsApi';
import QRScannerModal from '../components/common/QRScannerModal';
import CheckNgayThongKe from '../components/checkngay/CheckNgayThongKe';
import { exportToExcel } from '../services/excelExport';
import { toYMD, parseDmyToYmd, formatYmdToDmy, shiftDate } from '../utils/dateUtils';
import { Search, RotateCw, ChevronLeft, ChevronRight, Download, CalendarCheck, Plus, X, QrCode, Loader2, List, BarChart3 } from 'lucide-react';

// Sheet CHECK_NGAY: id | ngày | mvd trả | mdh trả | ten gian | mã gian
const normalizeDate = (val) => toYMD(val) || parseDmyToYmd(val) || '';
const normMvd = (v) => (v ?? '').toString().trim().toUpperCase();

export default function CheckNgayPage() {
  const { showToast } = useToast();
  const todayStr = toYMD(new Date());

  const [rows, setRows] = useState([]);
  const [hhMvdSet, setHhMvdSet] = useState(() => new Set());
  const [hhRows, setHhRows] = useState([]);
  const [tab, setTab] = useState('list'); // 'list' | 'thongke'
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
        fetchSheetData(`${CONFIG.hhbhSheetName}!A:W`, null, true),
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
      // Dữ liệu Hàng hoàn cho trang Thống kê: B ngày nhận, C mvd, D mvd 2, E mã gian, W mã đơn hàng
      setHhRows(
        (hhRows || [])
          .slice(1)
          .map((r) => ({
            ngay: normalizeDate(r[1]),
            mvd: (r[2] ?? '').toString().trim(),
            mvd_2: (r[3] ?? '').toString().trim(),
            ma_gian: (r[4] ?? '').toString().trim(),
            id_dh: (r[22] ?? '').toString().trim(),
          }))
          .filter((r) => r.mvd || r.mvd_2)
      );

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

  // ---- Thêm mới dòng vào CHECK_NGAY ----
  const emptyForm = (ngay = todayStr, tenGian = '', maGian = '') => ({ ngay, mvd: '', mdh: '', ten_gian: tenGian, ma_gian: maGian });
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const mvdInputRef = React.useRef(null);

  // Gợi ý tên gian từ dữ liệu cũ (tên gian -> mã gian)
  const tenGianOptions = useMemo(() => {
    const m = new Map();
    rows.forEach((r) => {
      if (r.ten_gian && !m.has(r.ten_gian)) m.set(r.ten_gian, r.ma_gian);
    });
    return [...m.keys()].sort((a, b) => a.localeCompare(b, 'vi'));
  }, [rows]);

  const openAdd = () => {
    setAddForm(emptyForm(toDate || todayStr));
    setAddOpen(true);
    setTimeout(() => mvdInputRef.current?.focus(), 100);
  };

  const setField = (k, v) =>
    setAddForm((prev) => {
      const next = { ...prev, [k]: v };
      // Chọn tên gian dạng "Best Buy (CGV)" thì tự điền mã gian CGV nếu còn trống
      if (k === 'ten_gian' && !prev.ma_gian) {
        const known = rows.find((r) => r.ten_gian === v && r.ma_gian && r.ma_gian !== '-');
        const m = v.match(/\(([A-Za-z0-9]{2,6})\)\s*$/);
        if (known) next.ma_gian = known.ma_gian;
        else if (m) next.ma_gian = m[1].toUpperCase();
      }
      return next;
    });

  const handleAddSave = async (keepOpen) => {
    const mvd = addForm.mvd.trim();
    const mdh = addForm.mdh.trim();
    if (!mvd && !mdh) {
      showToast('Vui lòng nhập MVD trả hoặc MDH trả', 'warning');
      return;
    }
    const dup = mvd && rows.find((r) => r.mvd && r.mvd.toUpperCase() === mvd.toUpperCase());
    if (dup && !window.confirm(`MVD ${mvd} đã có ở dòng ID ${dup.id || '?'} (${dup.ngayRaw}). Vẫn thêm?`)) return;

    const nextId = rows.reduce((max, r) => Math.max(max, parseInt(r.id, 10) || 0), 0) + 1;
    // Ghi ngày theo đúng định dạng đang dùng trong sheet
    const lastRaw = [...rows].reverse().find((r) => r.ngayRaw)?.ngayRaw || '';
    const ngayOut = lastRaw.includes('/') ? formatYmdToDmy(addForm.ngay) : addForm.ngay;

    setSaving(true);
    try {
      const ok = await appendSheetData(`${CONFIG.checkNgaySheetName}!A:A`, [
        [String(nextId), ngayOut, mvd, mdh, addForm.ten_gian.trim(), addForm.ma_gian.trim()],
      ]);
      if (!ok) throw new Error('Không ghi được vào Google Sheet');
      showToast(`Đã thêm dòng ID ${nextId}`, 'success');
      if (addForm.ngay < fromDate || addForm.ngay > toDate) {
        setFromDate(addForm.ngay);
        setToDate(addForm.ngay);
      }
      if (keepOpen) {
        setAddForm(emptyForm(addForm.ngay, addForm.ten_gian, addForm.ma_gian));
        setTimeout(() => mvdInputRef.current?.focus(), 50);
      } else {
        setAddOpen(false);
      }
      loadData();
    } catch (err) {
      showToast('Lỗi thêm mới: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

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
      {/* Tab Danh sách / Thống kê */}
      <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-xs self-start">
        {[
          ['list', 'Danh sách', List],
          ['thongke', 'Thống kê', BarChart3],
        ].map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`h-8 px-4 flex items-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              tab === key ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Bộ lọc */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 mr-1">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <h2 className="font-bold text-slate-800 text-sm">Check ngày</h2>
        </div>

        {tab === 'list' && (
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
        )}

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

        {tab === 'list' && (
        <>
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
        </>
        )}

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={openAdd}
            className="h-8 px-3 flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm mới
          </button>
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

      {tab === 'thongke' ? (
        <CheckNgayThongKe checkRows={rows} hhRows={hhRows} fromDate={fromDate} toDate={toDate} />
      ) : (
      <>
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
      </>
      )}

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => !saving && setAddOpen(false)} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddSave(false);
            }}
            className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-800 text-sm">Thêm dòng Check ngày</h3>
              <button type="button" onClick={() => setAddOpen(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <label className="block">
                <span className="block font-bold text-slate-500 mb-1">Ngày</span>
                <div className="flex items-center h-9 px-1 bg-slate-50 border border-slate-200 rounded-lg">
                  <DateRangePicker single value={addForm.ngay} onChange={(v) => setField('ngay', v)} />
                </div>
              </label>
              <label className="block">
                <span className="block font-bold text-slate-500 mb-1">MVD trả</span>
                <div className="flex gap-2">
                  <input
                    ref={mvdInputRef}
                    value={addForm.mvd}
                    onChange={(e) => setField('mvd', e.target.value)}
                    placeholder="Nhập hoặc quét MVD trả..."
                    className="flex-1 h-9 px-3 border border-slate-300 rounded-lg font-mono font-bold outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                  <button
                    type="button"
                    onClick={() => setScanOpen(true)}
                    className="h-9 px-3 flex items-center gap-1 border border-slate-300 rounded-lg text-slate-700 font-bold hover:bg-slate-50"
                  >
                    <QrCode className="w-4 h-4" /> QR
                  </button>
                </div>
              </label>
              <label className="block">
                <span className="block font-bold text-slate-500 mb-1">MDH trả</span>
                <input
                  value={addForm.mdh}
                  onChange={(e) => setField('mdh', e.target.value)}
                  placeholder="Mã đơn hàng trả..."
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg font-mono outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="block col-span-2">
                  <span className="block font-bold text-slate-500 mb-1">Tên gian</span>
                  <input
                    list="check-ngay-ten-gian"
                    value={addForm.ten_gian}
                    onChange={(e) => setField('ten_gian', e.target.value)}
                    placeholder="VD: Best Buy (CGV)"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                  <datalist id="check-ngay-ten-gian">
                    {tenGianOptions.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </label>
                <label className="block">
                  <span className="block font-bold text-slate-500 mb-1">Mã gian</span>
                  <input
                    value={addForm.ma_gian}
                    onChange={(e) => setField('ma_gian', e.target.value.toUpperCase())}
                    placeholder="CGV"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg font-bold uppercase outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                </label>
              </div>
              <p className="text-[11px] text-slate-400">ID tự tăng theo số lớn nhất trong sheet.</p>
            </div>
            <div className="flex items-center gap-2 px-4 py-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-4 h-9 border border-slate-200 rounded-lg text-sm font-bold text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleAddSave(true)}
                className="px-3 h-9 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-bold disabled:opacity-60"
              >
                Thêm &amp; nhập tiếp
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-9 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-bold disabled:opacity-60"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Thêm mới
              </button>
            </div>
          </form>
        </div>
      )}

      <QRScannerModal
        isOpen={scanOpen}
        title="Quét MVD trả"
        onClose={() => setScanOpen(false)}
        onScanSuccess={(val) => {
          setField('mvd', (val || '').trim());
          setScanOpen(false);
        }}
      />

      {tab === 'list' && (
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
      )}
    </div>
  );
}
