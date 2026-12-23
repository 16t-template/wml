import React, { useState, useEffect, useMemo, useCallback } from 'react';
import SearchSelect from '../components/common/SearchSelect';
import DateRangePicker from '../components/common/DateRangePicker';
import ClearFiltersButton from '../components/common/ClearFiltersButton';
import { SavedFiltersButton } from '../components/common/SavedFilters';
import Pagination from '../components/common/Pagination';
import FooterPortal from '../components/common/FooterPortal';
import { useToast } from '../context/ToastContext';
import { useColumnWidths } from '../context/ColumnWidthContext';
import { CONFIG } from '../config/config';
import { fetchSheetData, appendSheetData, batchUpdateSheetValues, deleteSheetRow, deleteSheetRows } from '../services/googleSheetsApi';
import QRScannerModal from '../components/common/QRScannerModal';
import CheckNgayThongKe from '../components/checkngay/CheckNgayThongKe';
import HangHoanQuickEdit from '../components/checkngay/HangHoanQuickEdit';
import CheckNgayPasteModal from '../components/checkngay/CheckNgayPasteModal';
import { exportToExcel } from '../services/excelExport';
import { toYMD, parseDmyToYmd, formatYmdToDmy, shiftDate } from '../utils/dateUtils';
import { Search, RotateCw, ChevronLeft, ChevronRight, Download, CalendarCheck, Plus, X, QrCode, Loader2, List, ClipboardPaste, BarChart3, Trash2, SlidersHorizontal } from 'lucide-react';

// Sheet CHECK_NGAY: id | ngày | mvd trả | mdh trả | ten gian | mã gian
const normalizeDate = (val) => toYMD(val) || parseDmyToYmd(val) || '';
const normMvd = (v) => (v ?? '').toString().trim().toUpperCase();
// Mã gian hiển thị: lấy cột Mã gian; nếu trống hoặc "-" thì lấy mã trong ngoặc của Tên gian, vd "Best Buy (CGV)" -> CGV
const deriveGian = (maGian, tenGian) => {
  const mg = (maGian || '').trim().toUpperCase();
  if (mg && mg !== '-') return mg;
  const m = (tenGian || '').match(/\(([A-Za-z0-9]{2,6})\)\s*$/);
  return m ? m[1].toUpperCase() : '';
};

export default function CheckNgayPage({ onNavigate }) {
  const { showToast } = useToast();
  const { isColumnVisible, toggleColumnVisibility, getColStyle, getOrderedColumns } = useColumnWidths();
  const todayStr = toYMD(new Date());

  const [rows, setRows] = useState([]);
  const [hhMvdSet, setHhMvdSet] = useState(() => new Set());
  const [hhRows, setHhRows] = useState([]);
  const [tab, setTab] = useState('list'); // 'list' | 'thongke'
  const [tkGian, setTkGian] = useState('');
  const [tkKho, setTkKho] = useState('');
  const [tkTrangThai, setTkTrangThai] = useState('');
  const [statusFilter, setStatusFilter] = useState(''); // '' | 'co' | 'chua'
  const [loading, setLoading] = useState(false);
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [maGianFilter, setMaGianFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [searchScanOpen, setSearchScanOpen] = useState(false);
  const [columnMenuOpen, setColumnMenuOpen] = useState(false);
  const visibleColumns = {
    id: isColumnVisible('check_ngay', 'id'), ngay: isColumnVisible('check_ngay', 'ngay'),
    mvd: isColumnVisible('check_ngay', 'mvd'), mdh: isColumnVisible('check_ngay', 'mdh'),
    tenGian: isColumnVisible('check_ngay', 'ten_gian'), maGian: isColumnVisible('check_ngay', 'ma_gian'),
    trangThai: isColumnVisible('check_ngay', 'trang_thai'),
  };
  const checkNgayOrder = getOrderedColumns('check_ngay').map((c) => c.key);
  const orderStyle = (key) => ({ order: checkNgayOrder.indexOf(key) });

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
          .map((r, idx) => ({
            rowIndex: idx + 2,
            ngay: normalizeDate(r[1]),
            mvd: (r[2] ?? '').toString().trim(),
            mvd_2: (r[3] ?? '').toString().trim(),
            ma_gian: (r[4] ?? '').toString().trim(),
            id_dh: (r[22] ?? '').toString().trim(),
            sku_ct: (r[10] ?? '').toString().trim(),
            trang_thai: (r[15] ?? '').toString().trim(),
            kho: (r[20] ?? '').toString().trim(),
            sku: (r[9] ?? '').toString().trim(),
            ten_sp: (r[12] ?? '').toString().trim(),
            ghi_chu: (r[13] ?? '').toString(),
            tinh_trang: (r[14] ?? '').toString().trim(),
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
            gian: deriveGian((r[iMaGian] ?? '').toString(), (r[iTenGian] ?? '').toString()),
          };
        })
        .filter((r) => r.id || r.mvd || r.ngayRaw);
      setRows(parsed);
      setSelected(new Set());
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

  const [pasteOpen, setPasteOpen] = useState(false); // dán nhiều dòng
  const [editHhRow, setEditHhRow] = useState(null); // dòng Hàng hoàn đang sửa (tab Thống kê)
  const [editRow, setEditRow] = useState(null); // dòng đang sửa (null = thêm mới)

  const openEdit = (r) => {
    setEditRow(r);
    setAddForm({ ngay: r.ngay || todayStr, mvd: r.mvd, mdh: r.mdh, ten_gian: r.ten_gian, ma_gian: r.gian || r.ma_gian });
    setAddOpen(true);
    setTimeout(() => mvdInputRef.current?.focus(), 100);
  };

  const handleDelete = async () => {
    if (!editRow) return;
    if (!window.confirm(`Xóa dòng ID ${editRow.id || '?'} (MVD ${editRow.mvd || '-'}) khỏi sheet CHECK_NGAY?`)) return;
    setSaving(true);
    try {
      const ok = await deleteSheetRow(CONFIG.checkNgaySheetName, editRow.rowIndex);
      if (!ok) throw new Error('Không xóa được dòng trên Google Sheet');
      showToast(`Đã xóa dòng ID ${editRow.id || ''}`, 'success');
      setAddOpen(false);
      setEditRow(null);
      loadData();
    } catch (err) {
      showToast('Lỗi xóa: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // ---- Chọn nhiều dòng để xóa ----
  const [selected, setSelected] = useState(() => new Set()); // rowIndex các dòng đã tích
  const toggleSel = (ri) =>
    setSelected((prev) => {
      const n = new Set(prev);
      n.has(ri) ? n.delete(ri) : n.add(ri);
      return n;
    });

  // Xóa các dòng theo rowIndex (1 dòng từ nút thùng rác, hoặc các dòng đã tích)
  const deleteRows = async (list) => {
    if (list.length === 0) return;
    const ids = list.map((r) => r.id || '?');
    const msg =
      list.length === 1
        ? `Xóa dòng ID ${ids[0]} (MVD ${list[0].mvd || '-'}) khỏi sheet CHECK_NGAY?`
        : `Xóa ${list.length} dòng (ID ${ids.slice(0, 10).join(', ')}${ids.length > 10 ? '…' : ''}) khỏi sheet CHECK_NGAY?
Không hoàn tác được.`;
    if (!window.confirm(msg)) return;
    setLoading(true);
    try {
      const ok = await deleteSheetRows(CONFIG.checkNgaySheetName, list.map((r) => r.rowIndex));
      if (!ok) throw new Error('Không xóa được trên Google Sheet');
      showToast(`Đã xóa ${list.length} dòng`, 'success');
      setSelected(new Set());
      await loadData();
    } catch (err) {
      showToast('Lỗi xóa: ' + err.message, 'error');
      setLoading(false);
    }
  };

  const openAdd = () => {
    setEditRow(null);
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
    const dup =
      mvd &&
      rows.find(
        (r) => r.mvd && r.mvd.toUpperCase() === mvd.toUpperCase() && (!editRow || r.rowIndex !== editRow.rowIndex)
      );
    if (dup && !window.confirm(`MVD ${mvd} đã có ở dòng ID ${dup.id || '?'} (${dup.ngayRaw}). Vẫn lưu?`)) return;

    if (editRow) {
      const raw = editRow.ngayRaw || [...rows].reverse().find((r) => r.ngayRaw)?.ngayRaw || '';
      const ngayEdit = raw.includes('/') ? formatYmdToDmy(addForm.ngay) : addForm.ngay;
      setSaving(true);
      try {
        const ok = await batchUpdateSheetValues([
          {
            range: `${CONFIG.checkNgaySheetName}!B${editRow.rowIndex}:F${editRow.rowIndex}`,
            values: [[ngayEdit, mvd, mdh, addForm.ten_gian.trim(), addForm.ma_gian.trim()]],
          },
        ]);
        if (!ok) throw new Error('Không ghi được vào Google Sheet');
        showToast(`Đã lưu dòng ID ${editRow.id || ''}`, 'success');
        setAddOpen(false);
        setEditRow(null);
        loadData();
      } catch (err) {
        showToast('Lỗi lưu: ' + err.message, 'error');
      } finally {
        setSaving(false);
      }
      return;
    }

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

  // Bỏ lọc: về mặc định như lúc mới mở (hôm nay, không lọc gì)
  const filtersActive =
    fromDate !== todayStr || toDate !== todayStr || !!maGianFilter || !!searchTerm || !!statusFilter || !!tkGian || !!tkKho || !!tkTrangThai;
  const clearFilters = () => {
    setFromDate(todayStr);
    setToDate(todayStr);
    setMaGianFilter('');
    setSearchTerm('');
    setStatusFilter('');
    setTkGian('');
    setTkKho('');
    setTkTrangThai('');
    setCurrentPage(1);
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
      if (!r.gian) return;
      map.set(r.gian, (map.get(r.gian) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [inRange]);

  // Cột ảo Trạng thái: MVD trả đã có trong Hàng hoàn → "Có", chưa có → "Chưa thấy"
  const statusOf = useCallback((r) => (r.mvd && hhMvdSet.has(normMvd(r.mvd)) ? 'co' : 'chua'), [hhMvdSet]);

  const statusCounts = useMemo(() => {
    let co = 0;
    inRange.forEach((r) => {
      if (maGianFilter && r.gian !== maGianFilter) return;
      if (statusOf(r) === 'co') co++;
    });
    const all = maGianFilter ? inRange.filter((r) => r.gian === maGianFilter).length : inRange.length;
    return { co, chua: all - co };
  }, [inRange, maGianFilter, statusOf]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return inRange
      .filter((r) => {
        if (maGianFilter && r.gian !== maGianFilter) return false;
        if (statusFilter && statusOf(r) !== statusFilter) return false;
        if (!q) return true;
        return [r.id, r.mvd, r.mdh, r.ten_gian, r.gian].some((v) => v.toLowerCase().includes(q));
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
  const selectedRows = rows.filter((r) => selected.has(r.rowIndex));
  const allPageSel = pageRows.length > 0 && pageRows.every((r) => selected.has(r.rowIndex));
  const somePageSel = pageRows.some((r) => selected.has(r.rowIndex));
  const openHangHoanFromCheckNgay = (r) => {
    try {
      localStorage.setItem('hanghoan_prefill', JSON.stringify({
        mvd: r.mvd || '',
        ma_gian: r.gian || '',
        ngay_nhan: r.ngay || '',
      }));
    } catch {}
    onNavigate?.('hang_hoan');
    window.setTimeout(() => window.dispatchEvent(new Event('hanghoan-prefill')), 120);
  };
  const toggleAllPage = () =>
    setSelected((prev) => {
      const n = new Set(prev);
      pageRows.forEach((r) => (allPageSel ? n.delete(r.rowIndex) : n.add(r.rowIndex)));
      return n;
    });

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
      r.gian,
      statusOf(r) === 'co' ? 'Có' : 'Chưa thấy',
    ]);
    exportToExcel(`Check_ngay_${fromDate}_${toDate}`, 'CHECK_NGAY', headers, data);
  };

  // Lựa chọn cho bộ lọc tab Thống kê (theo khoảng ngày đang lọc)
  const tkOptions = useMemo(() => {
    const inD = (d) => d && (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
    const gians = new Set();
    const khos = new Set();
    hhRows.forEach((r) => {
      if (!inD(r.ngay)) return;
      if (r.ma_gian) gians.add(r.ma_gian.toUpperCase());
      if (r.kho) khos.add(r.kho.toUpperCase());
    });
    rows.forEach((r) => {
      if (inD(r.ngay) && r.gian) gians.add(r.gian);
    });
    return { gians: [...gians].sort(), khos: [...khos].sort() };
  }, [hhRows, rows, fromDate, toDate]);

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
        </div>

        {(
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            placeholder={tab === 'thongke' ? 'Tìm MVD, MDH, mã gian, SKU, tên gian...' : 'Tìm ID, MVD trả, MDH trả, tên gian, mã gian...'}
            className="w-full h-8 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-200"
          />
          <button type="button" onClick={() => setSearchScanOpen(true)} title="Quét QR để tìm kiếm" className="absolute right-1 top-1 h-6 w-7 flex items-center justify-center rounded-md text-indigo-600 hover:bg-indigo-50">
            <QrCode className="w-4 h-4" />
          </button>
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

        {tab === 'thongke' && (
          <>
            <SearchSelect
              value={tkGian}
              onChange={setTkGian}
              options={tkOptions.gians}
              placeholder="Tất cả mã gian"
              className="w-36"
              title="Lọc mã gian (cả 2 bảng)"
            />
            <select value={tkKho} onChange={(e) => setTkKho(e.target.value)} className="h-8 px-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none" title="Lọc kho (bảng Hàng hoàn)">
              <option value="">Tất cả kho</option>
              {tkOptions.khos.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <select value={tkTrangThai} onChange={(e) => setTkTrangThai(e.target.value)} className="h-8 px-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none" title="Lọc trạng thái (bảng Hàng hoàn)">
              <option value="">Tất cả trạng thái</option>
              <option value="hoan">Hoàn</option>
              <option value="tra">Trả</option>
            </select>
          </>
        )}

        {tab === 'list' && (
        <>
        <SearchSelect
          value={maGianFilter}
          onChange={(v) => {
            setMaGianFilter(v);
            setCurrentPage(1);
          }}
          options={maGianOptions.map(([mg, n]) => ({ value: mg, label: `${mg} (${n})` }))}
          placeholder="Tất cả mã gian"
          className="w-28 sm:w-36"
        />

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

        </>
        )}

        <ClearFiltersButton onClick={clearFilters} active={filtersActive} />
        {tab === 'list' ? (
          <SavedFiltersButton
            key="list"
            storageKey="loc_da_luu_checkngay"
            fields={[
              { key: 'maGian', value: maGianFilter, set: setMaGianFilter },
              { key: 'trangThai', value: statusFilter, set: setStatusFilter, label: (v) => (v === 'co' ? 'Có' : 'Chưa thấy') },
            ]}
            onApply={() => setCurrentPage(1)}
          />
        ) : (
          <SavedFiltersButton
            key="thongke"
            storageKey="loc_da_luu_checkngay_thongke"
            fields={[
              { key: 'gian', value: tkGian, set: setTkGian },
              { key: 'kho', value: tkKho, set: setTkKho },
              { key: 'trangThai', value: tkTrangThai, set: setTkTrangThai },
            ]}
          />
        )}

        <div className="ml-auto flex items-center gap-2">
          {tab === 'list' && selectedRows.length > 0 && (
            <>
              <button
                onClick={() => deleteRows(selectedRows)}
                disabled={loading}
                className="h-8 px-3 flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa {selectedRows.length} dòng
              </button>
              <button
                onClick={() => setSelected(new Set())}
                className="h-8 px-2 text-xs font-bold text-slate-500 hover:text-slate-700"
                title="Bỏ chọn tất cả"
              >
                Bỏ chọn
              </button>
            </>
          )}
          <button
            onClick={openAdd}
            title="Thêm mới"
            className="h-8 w-9 sm:w-auto sm:px-3 flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Thêm mới</span>
          </button>
          <button
            onClick={() => setPasteOpen(true)}
            title="Dán nhiều dòng copy từ Excel / Google Sheet"
            className="h-8 w-9 sm:w-auto sm:px-3 flex items-center justify-center gap-1.5 bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 rounded-lg text-xs font-bold"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Dán nhiều dòng</span>
          </button>
          <button
            onClick={handleReload}
            disabled={loading}
            title="Tải lại (về hôm nay)"
            className="h-8 w-8 flex items-center justify-center bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <CheckNgayPasteModal
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        rows={rows}
        defaultDate={toDate || todayStr}
        onSaved={(d) => {
          if (d < fromDate || d > toDate) {
            setFromDate(d);
            setToDate(d);
          }
          loadData();
        }}
      />
      {editHhRow && (
        <HangHoanQuickEdit row={editHhRow} onClose={() => setEditHhRow(null)} onSaved={loadData} />
      )}

      {tab === 'thongke' ? (
        <CheckNgayThongKe checkRows={rows} hhRows={hhRows} fromDate={fromDate} toDate={toDate} onEditCheckRow={openEdit} onEditHhRow={setEditHhRow} searchTerm={searchTerm} gianFilter={tkGian} khoFilter={tkKho} trangThaiFilter={tkTrangThai} />
      ) : (
      <>
      {/* Bảng */}
      <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead style={{ display: 'block' }} className="bg-slate-100 text-slate-700 font-bold uppercase sticky top-0 z-10">
            <tr style={{ display: 'flex' }}>
              <th style={{ ...orderStyle('checkbox'), width: 44 }} className="pl-3 pr-1 py-2.5 w-8 text-center">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-indigo-600 cursor-pointer align-middle"
                  checked={allPageSel}
                  ref={(el) => el && (el.indeterminate = somePageSel && !allPageSel)}
                  onChange={toggleAllPage}
                  title="Chọn tất cả dòng trong trang"
                />
              </th>
              <th style={{ ...orderStyle('stt'), width: 44 }} className="px-2 py-2.5 w-10 text-center">#</th>
              {visibleColumns.id && <th style={{ ...getColStyle('check_ngay', 'id', 70), ...orderStyle('id') }} className="px-3 py-2.5 whitespace-nowrap">ID</th>}
              {visibleColumns.ngay && <th style={{ ...getColStyle('check_ngay', 'ngay', 100), ...orderStyle('ngay') }} className="px-3 py-2.5 whitespace-nowrap">Ngày</th>}
              {visibleColumns.mvd && <th style={{ ...getColStyle('check_ngay', 'mvd', 160), ...orderStyle('mvd') }} className="px-3 py-2.5 whitespace-nowrap">MVD trả</th>}
              {visibleColumns.mdh && <th style={{ ...getColStyle('check_ngay', 'mdh', 160), ...orderStyle('mdh') }} className="px-3 py-2.5 whitespace-nowrap">MDH trả</th>}
              {visibleColumns.tenGian && <th style={{ ...getColStyle('check_ngay', 'ten_gian', 180), ...orderStyle('ten_gian') }} className="px-3 py-2.5 whitespace-nowrap">Tên gian</th>}
              {visibleColumns.maGian && <th style={{ ...getColStyle('check_ngay', 'ma_gian', 100), ...orderStyle('ma_gian') }} className="px-3 py-2.5 whitespace-nowrap text-center">Mã gian</th>}
              {visibleColumns.trangThai && <th style={{ ...getColStyle('check_ngay', 'trang_thai', 110), ...orderStyle('trang_thai') }} className="px-3 py-2.5 whitespace-nowrap text-center">Trạng thái</th>}
              <th style={{ ...orderStyle('thao_tac'), width: 80 }} className="px-3 py-2.5 whitespace-nowrap text-center w-16">Thao tác</th>
            </tr>
          </thead>
          <tbody style={{ display: 'block' }} className="divide-y divide-slate-100">
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-3 py-10 text-center text-slate-400">
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-3 py-10 text-center text-slate-400">
                  Không có dữ liệu trong khoảng ngày đã chọn
                </td>
              </tr>
            ) : (
              pageRows.map((r, i) => {
                const dup = r.mvd && mvdCount.get(r.mvd) > 1;
                return (
                  <tr style={{ display: 'flex' }}
                    key={r.rowIndex}
                    onClick={() => openEdit(r)}
                    title="Bấm để sửa dòng này"
                    className={`cursor-pointer ${selected.has(r.rowIndex) ? 'bg-indigo-50 hover:bg-indigo-100/70' : 'hover:bg-indigo-50/60'}`}
                  >
                    <td style={{ ...orderStyle('checkbox'), width: 44 }} className="pl-3 pr-1 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="w-4 h-4 accent-indigo-600 cursor-pointer align-middle"
                        checked={selected.has(r.rowIndex)}
                        onChange={() => toggleSel(r.rowIndex)}
                      />
                    </td>
                    <td style={{ ...orderStyle('stt'), width: 44 }} className="px-2 py-2 text-center text-slate-400">{(page - 1) * pageSize + i + 1}</td>
                    {visibleColumns.id && <td style={{ ...getColStyle('check_ngay', 'id', 70), ...orderStyle('id') }} className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">{r.id || '-'}</td>}
                    {visibleColumns.ngay && <td style={{ ...getColStyle('check_ngay', 'ngay', 100), ...orderStyle('ngay') }} className="px-3 py-2 whitespace-nowrap">{formatYmdToDmy(r.ngay) || r.ngayRaw || '-'}</td>}
                    {visibleColumns.mvd && <td style={{ ...getColStyle('check_ngay', 'mvd', 160), ...orderStyle('mvd') }} className="px-3 py-2 font-mono font-bold text-slate-800 whitespace-nowrap">
                      {r.mvd || '-'}
                      {dup && (
                        <span
                          className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-bold"
                          title="MVD này xuất hiện nhiều lần trong sheet CHECK_NGAY"
                        >
                          Trùng {mvdCount.get(r.mvd)}
                        </span>
                      )}
                    </td>}
                    {visibleColumns.mdh && <td style={{ ...getColStyle('check_ngay', 'mdh', 160), ...orderStyle('mdh') }} className="px-3 py-2 font-mono text-blue-700 whitespace-nowrap">{r.mdh || '-'}</td>}
                    {visibleColumns.tenGian && <td style={{ ...getColStyle('check_ngay', 'ten_gian', 180), ...orderStyle('ten_gian') }} className="px-3 py-2 text-slate-700">{r.ten_gian || '-'}</td>}
                    {visibleColumns.maGian && <td style={{ ...getColStyle('check_ngay', 'ma_gian', 100), ...orderStyle('ma_gian') }} className="px-3 py-2 text-center font-bold text-slate-800">{r.gian || '-'}</td>}
                    {visibleColumns.trangThai && <td style={{ ...getColStyle('check_ngay', 'trang_thai', 110), ...orderStyle('trang_thai') }} className="px-3 py-2 text-center whitespace-nowrap">
                      {statusOf(r) === 'co' ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">Có</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-bold">Chưa thấy</span>
                      )}
                    </td>}
                    <td style={{ ...orderStyle('thao_tac'), width: 80 }} className="px-3 py-1 text-center">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openHangHoanFromCheckNgay(r);
                        }}
                        title="Thêm dòng này vào Hàng hoàn"
                        className="mr-1 px-1.5 py-1 rounded-md text-[10px] font-bold text-indigo-600 hover:bg-indigo-50"
                      >
                        Thêm HH
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteRows([r]);
                        }}
                        disabled={loading}
                        title="Xóa dòng này"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
              <h3 className="font-bold text-slate-800 text-sm">
                {editRow ? `Sửa dòng Check ngày · ID ${editRow.id || '?'}` : 'Thêm dòng Check ngày'}
              </h3>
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
              {!editRow && <p className="text-[11px] text-slate-400">ID tự tăng theo số lớn nhất trong sheet.</p>}
            </div>
            <div className="flex items-center gap-2 px-4 py-3 border-t border-slate-100">
              {editRow && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDelete}
                  className="px-3 h-9 flex items-center gap-1 bg-rose-50 border border-rose-200 text-rose-600 rounded-lg text-sm font-bold hover:bg-rose-100 disabled:opacity-60"
                >
                  <Trash2 className="w-4 h-4" /> Xóa
                </button>
              )}
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-4 h-9 border border-slate-200 rounded-lg text-sm font-bold text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
              {!editRow && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleAddSave(true)}
                className="px-3 h-9 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-bold disabled:opacity-60"
              >
                Thêm &amp; nhập tiếp
              </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-9 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-bold disabled:opacity-60"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {editRow ? 'Lưu thay đổi' : 'Thêm mới'}
              </button>
            </div>
          </form>
        </div>
      )}

      <QRScannerModal
        isOpen={searchScanOpen}
        title="Quét QR để tìm Check ngày"
        onClose={() => setSearchScanOpen(false)}
        onScanSuccess={(val) => {
          setSearchTerm((val || '').trim());
          setCurrentPage(1);
          setSearchScanOpen(false);
        }}
      />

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
