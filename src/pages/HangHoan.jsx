import { Plus } from 'lucide-react';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CONFIG } from '../config/config';
import {
  fetchSheetData,
  appendSheetData,
  batchUpdateSheetValues,
  deleteSheetRow,
} from '../services/googleSheetsApi';
import { exportToExcel } from '../services/excelExport';
import { toYMD, formatYmdToDmy, formatDateTimeNow } from '../utils/dateUtils';
import { matchMultiKeyword } from '../utils/searchUtils';

import HangHoanFilter from '../components/hanghoan/HangHoanFilter';
import HangHoanTable from '../components/hanghoan/HangHoanTable';
import HangHoanCardList from '../components/hanghoan/HangHoanCardList';
import HangHoanDrawer from '../components/hanghoan/HangHoanDrawer';
import ImagePreviewModal from '../components/common/ImagePreviewModal';
import QRScannerModal from '../components/common/QRScannerModal';
import { useAutoSync } from '../hooks/useAutoSync';

// Chuẩn hóa mã để so sánh; "-" coi như trống
const normCode = (v) => {
  const s = (v ?? '').toString().trim().toUpperCase();
  return s === '-' ? '' : s;
};

const inDateRange = (item, filters) => {
  const ngay = toYMD(item.ngay_nhan);
  if (filters.from && ngay < filters.from) return false;
  if (filters.to && ngay > filters.to) return false;
  return true;
};

// Kiểm tra 1 dòng theo mọi bộ lọc trừ ngày
const matchFilters = (item, filters) => {
  if (filters.kho && item.kho !== filters.kho) return false;
  if (filters.maGian && item.ma_gian !== filters.maGian) return false;

  if (filters.mvdPrefix && !normCode(item.mvd).startsWith(normCode(filters.mvdPrefix))) return false;

  if (filters.coSku || filters.sku) {
    const parent = normCode(item.sku);
    const detail = normCode(item.sku_ct);
    const hasSku = Boolean(parent || detail);
    if (filters.coSku === 'co' && !hasSku) return false;
    if (filters.coSku === 'khong' && hasSku) return false;
    if (filters.sku && parent !== filters.sku && detail !== filters.sku) return false;
  }

  if (filters.trangThai) {
    const itemTt = (item.trang_thai || '').toLowerCase().trim();
    const fTt = filters.trangThai.toLowerCase().trim();
    if (fTt === 'hoàn' || fTt === 'hoan') {
      if (itemTt !== 'hoàn' && itemTt !== 'hoan' && itemTt !== '') return false;
    } else if (fTt === 'trả' || fTt === 'tra') {
      if (itemTt !== 'trả' && itemTt !== 'tra') return false;
    } else if (itemTt !== fTt) {
      return false;
    }
  }

  if (filters.search) {
    const searchable = `${item.mvd || ''} ${item.mvd_2 || ''} ${item.ma_gian || ''} ${item.sku || ''} ${item.sku_ct || ''} ${item.ten_sp || ''} ${item.tinh_trang || ''} ${item.trang_thai || ''} ${item.id_dh || ''}`;
    if (!matchMultiKeyword(searchable, filters.search)) return false;
  }

  return true;
};

export default function HangHoanPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState([]);
  const [sanphamData, setSanphamData] = useState([]);
  const [udctData, setUdctData] = useState([]);
  const [hhShopDienData, setHhShopDienData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [checkNgaySet, setCheckNgaySet] = useState(null);

  // Filters
  const todayStr = toYMD(new Date());
  const [filters, setFilters] = useState({
    // Mở màn Hàng hoàn mặc định lọc theo hôm nay
    from: todayStr,
    to: todayStr,
    kho: '',
    maGian: '',
    trangThai: '',
    mvdPrefix: '', // ký tự đầu MVD, vd SPX / GRQ
    mvdPrefixLen: 1, // số ký tự đầu dùng để gom nhóm nút bấm nhanh
    coSku: '', // '' | 'co' | 'khong'
    sku: '', // SKU cha hoặc SKU CT cụ thể
    search: '',
  });

  // View Mode: 'card' on mobile by default, 'table' on desktop
  const [viewMode, setViewMode] = useState(() => {
    const saved = localStorage.getItem('hh_view_mode');
    if (saved) return saved;
    return window.innerWidth < 768 ? 'card' : 'table';
  });

  // Drawer state
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState('edit'); // 'create' | 'edit'
  const [selectedItem, setSelectedItem] = useState(null);
  const [drawerAutoScan, setDrawerAutoScan] = useState(false);
  const [prefillTick, setPrefillTick] = useState(0);
  const [returnToCheckNgay, setReturnToCheckNgay] = useState(false);

  // Image Preview Modal
  const [previewImage, setPreviewImage] = useState('');

  const [scannerOpen, setScannerOpen] = useState(false);
  const [continuousScanOpen, setContinuousScanOpen] = useState(false);
  const [drawerScanCallback, setDrawerScanCallback] = useState(null);

  const setViewModeAndSave = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('hh_view_mode', mode);
    } catch (e) {}
  };

  // Load All Required Data (HH_BH, DS_SP, UD_CT)
  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    // Tải song song sheet CHECK_NGAY để hiện cột "Check ngày" (Có / Chưa thấy)
    fetchSheetData(`${CONFIG.checkNgaySheetName}!A:F`, null, true)
      .then((ckRows) => {
        const set = new Set();
        if (ckRows && ckRows.length > 1) {
          const headers = ckRows[0].map((h) => (h || '').toString().trim().toLowerCase());
          const col = (names, fb) => {
            const i = headers.findIndex((h) => names.includes(h));
            return i >= 0 ? i : fb;
          };
          const iMvd = col(['mvd trả', 'mvd tra', 'mvd_tra', 'mvd'], 2);
          const iMdh = col(['mdh trả', 'mdh tra', 'mdh_tra', 'mdh'], 3);
          ckRows.slice(1).forEach((r) => {
            [r[iMvd], r[iMdh]].forEach((v) => {
              const k = (v ?? '').toString().trim().toUpperCase();
              if (k) set.add(k);
            });
          });
        }
        setCheckNgaySet(set);
      })
      .catch((err) => console.warn('Không tải được CHECK_NGAY:', err));
    try {
      // 1. Load Hang Hoan
      const rows = await fetchSheetData(`${CONFIG.hhbhSheetName}!A:Z`, null, true);
      if (rows && rows.length > 1) {
        const parsed = rows.slice(1).map((row, idx) => ({
          rowIndex: idx + 2,
          id: row[0] || '',
          ngay_nhan: toYMD(row[1] || ''),
          mvd: row[2] || '',
          mvd_2: row[3] || '',
          ma_gian: row[4] || '',
          anh_1: row[5] || '',
          anh_2: row[6] || '',
          anh_3: row[7] || '',
          ngay_xly: row[8] || '',
          sku: row[9] || '',
          sku_ct: row[10] || '',
          slg: row[11] || '',
          ten_sp: row[12] || '',
          ghi_chu: row[13] || '',
          tinh_trang: row[14] || '',
          trang_thai: row[15] || '',
          sku_slg: row[16] || '',
          id_nv: row[17] || '',
          udt: row[18] || '',
          mvd_gian: row[19] || '',
          kho: row[20] || '',
          lb3: row[21] || '',
          id_dh: row[22] || '',
          id_dh_ct: row[23] || '',
          stt: row[24] || '',
          danh_dau: row[25] || '',
        })).sort((a, b) => b.rowIndex - a.rowIndex);
        setData(parsed);
      } else {
        setData([]);
      }
    } catch (err) {
      console.error('Error loading Hang Hoan data:', err);
      showToast('Lỗi khi tải dữ liệu Hàng hoàn: ' + err.message, 'error');
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, [showToast]);

  // Lazy Load DS_SP when opening drawer or suggestions
  const ensureSanphamData = useCallback(async () => {
    if (sanphamData.length > 0) return sanphamData;
    try {
      const spRows = await fetchSheetData(CONFIG.sanphamSheetName);
      if (spRows && spRows.length > 1) {
        const parsedSp = spRows.slice(1).map((row) => {
          const c0 = (row[0] || '').toString().trim();
          const c1 = (row[1] || '').toString().trim();
          // SKU CT luôn luôn có độ dài > 5, SKU Cha ngắn hơn (<= 5)
          let skuCt = c0;
          let skuCha = c1;
          if (c0.length <= 5 && c1.length > 5) {
            skuCt = c1;
            skuCha = c0;
          }
          return {
            sku_ct: skuCt,
            sku_con: skuCt,
            id_sp_ct: skuCt,
            id_sp: skuCha,
            sku: skuCha,
            ten_sp: (row[2] || '').toString().trim(),
            ten: (row[2] || '').toString().trim(),
          };
        });
        setSanphamData(parsedSp);
        return parsedSp;
      }
    } catch (e) {
      console.error('Lazy load DS_SP error:', e);
    }
    return [];
  }, [sanphamData.length]);

  // Lazy Load UD_CT when needed for search or auto-match
  const ensureUdctData = useCallback(async () => {
    if (udctData.length > 0) return udctData;
    try {
      const udctRows = await fetchSheetData(CONFIG.udctSheetName, 'A1:AF900000');
      if (udctRows && udctRows.length > 1) {
        const parsedUdct = udctRows.slice(1).map((row, idx) => ({
          rowIndex: idx + 2,
          ngay: (row[4] || '').toString().trim(),
          san: (row[8] || '').toString().trim(),
          khung_h: (row[9] || '').toString().trim(),
          ma_gian: (row[10] || '').toString().trim(),
          mvd: (row[11] || '').toString().trim(),
          mdh: (row[12] || '').toString().trim(),
          sku_shop_up: (row[13] || '').toString().trim(),
          so_luong: (row[14] || '').toString().trim(),
          id_sp: (row[15] || '').toString().trim(),
          sku: (row[15] || '').toString().trim(),
          id_sp_ct: (row[16] || '').toString().trim(),
          sku_ct: (row[16] || '').toString().trim(),
          ten_sp: (row[17] || '').toString().trim(),
          slg_xuat: (row[18] || '').toString().trim(),
        }));
        setUdctData(parsedUdct);
        return parsedUdct;
      }
    } catch (e) {
      console.error('Lazy load UD_CT error:', e);
    }
    return [];
  }, [udctData.length]);

  // Lazy Load HH Shop điền để tra cứu bổ sung khi MVD không có trong UD_CT
  const ensureHhShopDienData = useCallback(async () => {
    if (hhShopDienData.length > 0) return hhShopDienData;
    try {
      const rows = await fetchSheetData(`${CONFIG.hhShopDienSheetName}!A:R`);
      if (rows && rows.length > 1) {
        const parsed = rows.slice(1).map((row, idx) => ({
          rowIndex: idx + 2,
          mvd: (row[3] || '').toString().trim(),
          mdh: (row[4] || '').toString().trim(),
          ma_gian: (row[5] || '').toString().trim(),
          sku: (row[6] || '').toString().trim(),
          ten_sp: (row[7] || '').toString().trim(),
          mvd_tra: (row[8] || '').toString().trim(),
          sku_tra: (row[9] || '').toString().trim(),
        }));
        setHhShopDienData(parsed);
        return parsed;
      }
    } catch (e) {
      console.error('Lazy load HH Shop điền error:', e);
    }
    return [];
  }, [hhShopDienData.length]);

  useEffect(() => {
    loadData();
    // Preload for offline suggestions
    if (navigator.onLine) {
      ensureSanphamData();
      ensureUdctData();
      ensureHhShopDienData();
    }
  }, [loadData, ensureSanphamData, ensureUdctData, ensureHhShopDienData]);

  // Tự động quét Realtime ngầm mỗi 25s và làm mới khi quay lại tab
  useAutoSync(loadData, { sheetName: CONFIG.hhbhSheetName });

  // Compute Distinct Values for Filters
  const khoList = useMemo(() => {
    return [...new Set(data.map((i) => i.kho).filter(Boolean))].sort();
  }, [data]);

  const maGianList = useMemo(() => {
    return [...new Set(data.map((i) => i.ma_gian).filter(Boolean))].sort();
  }, [data]);

  // Số lượng và gợi ý trong bộ lọc nâng cao. Mỗi nhóm đếm theo ngày + các lọc khác đang bật
  // (bỏ qua chính nó), nên con số đúng bằng số dòng sẽ ra khi bấm nút đó.
  const { mvdPrefixList, skuOptions, filterCounts } = useMemo(() => {
    const rows = data.filter((item) => inDateRange(item, filters));
    const pick = (override) => {
      const f = { ...filters, ...override };
      return rows.filter((item) => matchFilters(item, f));
    };
    const count = (key, values) => {
      const base = pick({ [key]: '' });
      const out = { '': base.length };
      values.forEach((v) => {
        out[v] = base.filter((item) => matchFilters(item, { [key]: v })).length;
      });
      return out;
    };
    const add = (m, k) => k && m.set(k, (m.get(k) || 0) + 1);

    const prefixes = new Map();
    pick({ mvdPrefix: '' }).forEach((item) => add(prefixes, normCode(item.mvd).slice(0, filters.mvdPrefixLen || 1)));

    // Chọn "Không có SKU" sẽ bỏ SKU cụ thể và ngược lại, nên đếm khi đã bỏ lọc kia
    const skus = new Map();
    pick({ sku: '', coSku: filters.coSku === 'khong' ? '' : filters.coSku }).forEach((item) => {
      new Set([normCode(item.sku), normCode(item.sku_ct)]).forEach((k) => add(skus, k));
    });
    const coSku = count('coSku', ['co']);
    coSku.khong = pick({ coSku: 'khong', sku: '' }).length;

    return {
      mvdPrefixList: [...prefixes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
      skuOptions: [...skus.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([value, n]) => ({ value, label: `${value} (${n})` })),
      filterCounts: { kho: count('kho', ['KHO', 'BH']), trangThai: count('trangThai', ['Hoàn', 'Trả']), coSku },
    };
  }, [data, filters]);

  // Compute SKU Tong Map
  const skuTongMap = useMemo(() => {
    const byMvd = new Map();
    data.forEach((item) => {
      const mvd = (item.mvd || '').toString().trim();
      const ngay = (item.ngay_nhan || '').toString().trim();
      if (!mvd || !ngay) return;

      const key = `${ngay}|${mvd}`;
      if (!byMvd.has(key)) {
        byMvd.set(key, { ma_gian: '', skuMap: new Map() });
      }
      const bucket = byMvd.get(key);
      if (!bucket.ma_gian && item.ma_gian) bucket.ma_gian = (item.ma_gian || '').toString().trim();

      const skuVal = (item.sku || '').toString().trim();
      if (!skuVal) return;
      const slgVal = parseFloat(item.slg) || 0;
      
      const currentSlg = bucket.skuMap.get(skuVal) || 0;
      bucket.skuMap.set(skuVal, currentSlg + slgVal);
    });

    const result = new Map();
    byMvd.forEach((bucket, key) => {
      const items = [];
      bucket.skuMap.forEach((qty, sku) => {
        items.push(`${sku} x ${qty}`);
      });
      const skuTong = items.join(' + ');
      result.set(key, { ma_gian: bucket.ma_gian || '', skuTong });
    });
    return result;
  }, [data]);

  // Filtered Data: tìm kiếm luôn nằm trong khoảng ngày đang lọc.
  // otherDaysCount = số dòng khớp tìm kiếm nhưng ở ngày khác, để gợi ý mở rộng.
  const { filteredData, otherDaysCount } = useMemo(() => {
    const matched = data.filter((item) => matchFilters(item, filters));
    const inRange = matched.filter((item) => inDateRange(item, filters));
    return {
      filteredData: inRange.sort((a, b) => b.rowIndex - a.rowIndex),
      otherDaysCount: filters.search.trim() ? matched.length - inRange.length : 0,
    };
  }, [data, filters]);

  // Row Selection State
  const [selectedIds, setSelectedIds] = useState([]);

  // Handle Detail Open
  const handleOpenDetail = (item) => {
    ensureSanphamData();
    ensureUdctData();
    setSelectedItem(item);
    setDrawerMode('edit');
    setDrawerAutoScan(false);
    setIsDrawerOpen(true);
  };


  // Mở Form Thêm Mới đồng thời tự động kích hoạt máy quét QR / Barcode
  const handleOpenCreateWithScan = (opts = {}) => {
    if (user?.role === 'kinhdoanh') {
      showToast('Tài khoản KINHDOANH không được thêm mới Dữ liệu Hàng hoàn.', 'warning');
      return;
    }
    ensureSanphamData();
    ensureUdctData();
    setSelectedItem({
      ngay_nhan: opts.ngay_nhan || filters.to || filters.from || todayStr,
      mvd: '',
      mvd_2: '',
      ma_gian: '',
      anh_1: '',
      anh_2: '',
      anh_3: '',
      sku: '',
      sku_ct: '',
      slg: '1',
      tinh_trang: '',
      trang_thai: 'Hoàn',
      ten_sp: '',
      kho: 'KHO',
      id_dh: '',
      ghi_chu: '',
    });
    setDrawerMode('create');
    setDrawerAutoScan(true);
    setIsDrawerOpen(true);
  };

  // mvd: điền sẵn MVD (khi tìm không thấy). Hàm này cũng gắn thẳng vào onClick nên bỏ qua event.
  const handleOpenCreate = (mvd) => {
    if (user?.role === 'kinhdoanh') {
      showToast('Tài khoản KINHDOANH không được thêm mới Dữ liệu Hàng hoàn.', 'warning');
      return;
    }
    ensureSanphamData();
    ensureUdctData();
    setSelectedItem({
      ngay_nhan: filters.to || filters.from || todayStr,
      mvd: typeof mvd === 'string' ? mvd : '',
      mvd_2: '',
      ma_gian: '',
      anh_1: '',
      anh_2: '',
      anh_3: '',
      sku: '',
      sku_ct: '',
      slg: '1',
      tinh_trang: '',
      trang_thai: 'Hoàn',
      ten_sp: '',
      kho: 'KHO',
      id_dh: '',
      ghi_chu: '',
    });
    setDrawerMode('create');
    setDrawerAutoScan(false);
    setIsDrawerOpen(true);
  };

  // Tìm một mã (chữ + số liền nhau, từ 6 ký tự) mà không ra dòng nào -> cho thêm mới với mã đó
  const searchCode = filters.search.trim().toUpperCase();
  const emptyAction =
    !loading && /^[A-Z0-9]{6,}$/.test(searchCode) ? (
      <button
        type="button"
        onClick={() => handleOpenCreate(searchCode)}
        className="mt-3 mx-auto px-4 py-2 flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold"
      >
        <Plus className="w-4 h-4" />
        Thêm mới với MVD {searchCode}
      </button>
    ) : null;

  // Nhận dữ liệu chuyển từ module Check ngày để mở form thêm mới đã điền sẵn.
  useEffect(() => {
    try {
      const raw = localStorage.getItem('hanghoan_prefill');
      if (!raw) return;
      const prefill = JSON.parse(raw);
      localStorage.removeItem('hanghoan_prefill');
      if (!prefill?.mvd && !prefill?.ma_gian) return;
      setReturnToCheckNgay(true);
      ensureSanphamData();
      ensureUdctData();
      setSelectedItem({
        ngay_nhan: prefill.ngay_nhan || todayStr,
        mvd: prefill.mvd || '', mvd_2: '', ma_gian: prefill.ma_gian || '',
        anh_1: '', anh_2: '', anh_3: '', sku: '', sku_ct: '', slg: '1',
        tinh_trang: '', trang_thai: 'Hoàn', ten_sp: '', kho: 'KHO', id_dh: '', ghi_chu: '',
      });
      setDrawerMode('create');
      setDrawerAutoScan(false);
      setIsDrawerOpen(true);
    } catch (err) {
      console.warn('Không đọc được dữ liệu chuyển từ Check ngày:', err);
    }
  }, [prefillTick]);

  useEffect(() => {
    const handlePrefill = () => setPrefillTick((v) => v + 1);
    window.addEventListener('hanghoan-prefill', handlePrefill);
    return () => window.removeEventListener('hanghoan-prefill', handlePrefill);
  }, []);

  const handleCopy = (item) => {
    if (user?.role === 'kinhdoanh') {
      showToast('Tài khoản KINHDOANH không được sao chép Dữ liệu Hàng hoàn.', 'warning');
      return;
    }
    setSelectedItem({
      ...item,
      id: '',
      rowIndex: null,
      sku: '',
      sku_ct: '',
      ten_sp: '',
      slg: '1',
      ghi_chu: '',
    });
    setDrawerMode('copy');
    setDrawerAutoScan(false);
    setIsDrawerOpen(true);
    showToast('Đã sao chép đơn: Đã xóa SKU để nhập mã mới, các thông tin khác giữ nguyên.', 'info');
  };

  // Handle Save (Create or Edit)
  const handleSave = async (formData) => {
    const isKinhDoanh = user?.role === 'kinhdoanh';
    const nowStr = formatDateTimeNow();
    const editorName = user?.name ? `${user.name} (${user.id})` : user?.id || 'User';

    if (drawerMode === 'create' || drawerMode === 'copy') {
      if (isKinhDoanh) {
        showToast('Tài khoản KINHDOANH không được thêm mới.', 'error');
        return;
      }
      const initGhiChu = `[${nowStr} - ${editorName}] Tạo mới`;
      const newRow = [
        `${Date.now()}`,
        formData.ngay_nhan || todayStr,
        (formData.mvd || '').trim(),
        (formData.mvd_2 || '').trim(),
        (formData.ma_gian || '').trim(),
        formData.anh_1 || '',
        formData.anh_2 || '',
        formData.anh_3 || '',
        '', // anh_4
        (formData.sku || '').trim(),
        (formData.sku_ct || '').trim(),
        formData.slg || '1',
        (formData.ten_sp || '').trim(),
        initGhiChu,
        (formData.tinh_trang || '').trim(),
        formData.trang_thai || 'Hoàn',
        '', // sku_slg
        editorName,
        nowStr,
        formData.mvd && formData.ma_gian ? `${formData.mvd}-${formData.ma_gian}` : '',
        formData.kho || 'KHO',
        '', // lb3
        (formData.id_dh || '').trim(),
        '', // id_dh_ct
        '', // stt
        '', // danh_dau
      ];

      try {
        const saved = await appendSheetData(`${CONFIG.hhbhSheetName}!A:A`, [newRow]);
        if (!saved) throw new Error('Google Sheets không xác nhận đã thêm dòng mới.');
        showToast('Đã thêm mới Hàng hoàn thành công!', 'success');
        setIsDrawerOpen(false);
        loadData();
        if (returnToCheckNgay) {
          window.history.pushState({}, '', '/check-ngay');
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
        return true;
      } catch (err) {
        console.error('Error adding Hang Hoan:', err);
        showToast('Lỗi khi thêm mới: ' + err.message, 'error');
        return false;
      }
    } else {
      // Edit mode
      const rowIndex = selectedItem.rowIndex;
      if (!rowIndex) {
        showToast('Không tìm thấy chỉ số hàng để cập nhật.', 'error');
        return;
      }

      if (isKinhDoanh) {
        // Only update MVD 2 and MDH
        const oldMvd2 = (selectedItem.mvd_2 || '').trim();
        const oldMdh = (selectedItem.id_dh || '').trim();
        const mvd2 = (formData.mvd_2 || '').trim();
        const mdh = (formData.id_dh || '').trim();

        const diffs = [];
        if (mvd2 !== oldMvd2) diffs.push(`MVD 2: "${oldMvd2}" ➔ "${mvd2}"`);
        if (mdh !== oldMdh) diffs.push(`MDH: "${oldMdh}" ➔ "${mdh}"`);

        let newGhiChu = selectedItem.ghi_chu || '';
        if (diffs.length > 0) {
          const logEntry = `[${nowStr} - ${editorName}] Sửa: ${diffs.join(', ')}`;
          newGhiChu = newGhiChu.trim() ? `${logEntry}\n${newGhiChu.trim()}` : logEntry;
        }

        try {
          await batchUpdateSheetValues([
            { range: `${CONFIG.hhbhSheetName}!D${rowIndex}`, values: [[mvd2]] },
            { range: `${CONFIG.hhbhSheetName}!N${rowIndex}`, values: [[newGhiChu]] },
            { range: `${CONFIG.hhbhSheetName}!R${rowIndex}`, values: [[editorName]] },
            { range: `${CONFIG.hhbhSheetName}!S${rowIndex}`, values: [[nowStr]] },
            { range: `${CONFIG.hhbhSheetName}!W${rowIndex}`, values: [[mdh]] },
          ]);
          showToast('Đã lưu MVD 2 & MDH thành công!', 'success');
          setIsDrawerOpen(false);
          loadData();
        } catch (err) {
          console.error('Error updating MVD 2:', err);
          showToast('Lỗi khi cập nhật MVD 2: ' + err.message, 'error');
        }
        return;
      }

      // Full Edit for other roles
      const diffs = [];
      if (formData.ngay_nhan !== selectedItem.ngay_nhan) diffs.push(`Ngày nhận: "${selectedItem.ngay_nhan}" ➔ "${formData.ngay_nhan}"`);
      if (formData.mvd !== selectedItem.mvd) diffs.push(`MVD: "${selectedItem.mvd}" ➔ "${formData.mvd}"`);
      if (formData.mvd_2 !== selectedItem.mvd_2) diffs.push(`MVD 2: "${selectedItem.mvd_2}" ➔ "${formData.mvd_2}"`);
      if (formData.ma_gian !== selectedItem.ma_gian) diffs.push(`Mã gian: "${selectedItem.ma_gian}" ➔ "${formData.ma_gian}"`);
      if (formData.sku !== selectedItem.sku) diffs.push(`SKU: "${selectedItem.sku}" ➔ "${formData.sku}"`);
      if (formData.sku_ct !== selectedItem.sku_ct) diffs.push(`SKU CT: "${selectedItem.sku_ct}" ➔ "${formData.sku_ct}"`);
      if (formData.slg !== selectedItem.slg) diffs.push(`SLG: "${selectedItem.slg}" ➔ "${formData.slg}"`);
      if (formData.tinh_trang !== selectedItem.tinh_trang) diffs.push(`Tình trạng: "${selectedItem.tinh_trang}" ➔ "${formData.tinh_trang}"`);
      if (formData.trang_thai !== selectedItem.trang_thai) diffs.push(`Trạng thái: "${selectedItem.trang_thai}" ➔ "${formData.trang_thai}"`);
      if (formData.ten_sp !== selectedItem.ten_sp) diffs.push(`Tên SP: "${selectedItem.ten_sp}" ➔ "${formData.ten_sp}"`);
      if (formData.kho !== selectedItem.kho) diffs.push(`Kho: "${selectedItem.kho}" ➔ "${formData.kho}"`);
      if (formData.id_dh !== selectedItem.id_dh) diffs.push(`MDH: "${selectedItem.id_dh}" ➔ "${formData.id_dh}"`);
      if (formData.anh_1 !== selectedItem.anh_1 || formData.anh_2 !== selectedItem.anh_2 || formData.anh_3 !== selectedItem.anh_3) {
        diffs.push('Ảnh: Cập nhật ảnh');
      }

      let newGhiChu = selectedItem.ghi_chu || '';
      if (diffs.length > 0) {
        const logEntry = `[${nowStr} - ${editorName}] Sửa: ${diffs.join(', ')}`;
        newGhiChu = newGhiChu.trim() ? `${logEntry}\n${newGhiChu.trim()}` : logEntry;
      }

      const updates = [
        { range: `${CONFIG.hhbhSheetName}!B${rowIndex}`, values: [[formData.ngay_nhan]] },
        { range: `${CONFIG.hhbhSheetName}!C${rowIndex}`, values: [[formData.mvd]] },
        { range: `${CONFIG.hhbhSheetName}!D${rowIndex}`, values: [[formData.mvd_2]] },
        { range: `${CONFIG.hhbhSheetName}!E${rowIndex}`, values: [[formData.ma_gian]] },
        { range: `${CONFIG.hhbhSheetName}!F${rowIndex}`, values: [[formData.anh_1]] },
        { range: `${CONFIG.hhbhSheetName}!G${rowIndex}`, values: [[formData.anh_2]] },
        { range: `${CONFIG.hhbhSheetName}!H${rowIndex}`, values: [[formData.anh_3]] },
        { range: `${CONFIG.hhbhSheetName}!J${rowIndex}`, values: [[formData.sku]] },
        { range: `${CONFIG.hhbhSheetName}!K${rowIndex}`, values: [[formData.sku_ct]] },
        { range: `${CONFIG.hhbhSheetName}!L${rowIndex}`, values: [[formData.slg]] },
        { range: `${CONFIG.hhbhSheetName}!M${rowIndex}`, values: [[formData.ten_sp]] },
        { range: `${CONFIG.hhbhSheetName}!N${rowIndex}`, values: [[newGhiChu]] },
        { range: `${CONFIG.hhbhSheetName}!O${rowIndex}`, values: [[formData.tinh_trang]] },
        { range: `${CONFIG.hhbhSheetName}!P${rowIndex}`, values: [[formData.trang_thai]] },
        { range: `${CONFIG.hhbhSheetName}!R${rowIndex}`, values: [[editorName]] },
        { range: `${CONFIG.hhbhSheetName}!S${rowIndex}`, values: [[nowStr]] },
        { range: `${CONFIG.hhbhSheetName}!T${rowIndex}`, values: [[(formData.mvd && formData.ma_gian) ? `${formData.mvd}-${formData.ma_gian}` : '']] },
        { range: `${CONFIG.hhbhSheetName}!U${rowIndex}`, values: [[formData.kho]] },
        { range: `${CONFIG.hhbhSheetName}!W${rowIndex}`, values: [[formData.id_dh]] },
      ];

      try {
        await batchUpdateSheetValues(updates);
        showToast('Đã lưu thay đổi thành công!', 'success');
        setIsDrawerOpen(false);
        loadData();
      } catch (err) {
        console.error('Error updating Hang Hoan:', err);
        showToast('Lỗi khi lưu thay đổi: ' + err.message, 'error');
      }
    }
  };

  const handleSaveRelated = async (edits) => {
    const updates = Object.entries(edits).flatMap(([rowIndex, item]) => ([
      { range: `${CONFIG.hhbhSheetName}!J${rowIndex}`, values: [[item.sku || '']] },
      { range: `${CONFIG.hhbhSheetName}!K${rowIndex}`, values: [[item.sku_ct || '']] },
      { range: `${CONFIG.hhbhSheetName}!L${rowIndex}`, values: [[item.slg || '1']] },
      { range: `${CONFIG.hhbhSheetName}!M${rowIndex}`, values: [[item.ten_sp || '']] },
      { range: `${CONFIG.hhbhSheetName}!O${rowIndex}`, values: [[item.tinh_trang || '']] },
      { range: `${CONFIG.hhbhSheetName}!P${rowIndex}`, values: [[item.trang_thai || 'Hoàn']] },
      { range: `${CONFIG.hhbhSheetName}!U${rowIndex}`, values: [[item.kho || 'KHO']] },
    ]));
    if (updates.length) await batchUpdateSheetValues(updates);
  };

  // Handle Delete
  const handleDelete = async () => {
    if (!selectedItem || !selectedItem.rowIndex) return;
    if (user?.role === 'kinhdoanh') {
      showToast('Tài khoản KINHDOANH không có quyền xóa.', 'error');
      return;
    }
    const confirmMsg = `Bạn có chắc chắn muốn xóa dòng Hàng hoàn này?\n- MVD: ${selectedItem.mvd || selectedItem.mvd_2 || '-'}\n- SKU CT: ${selectedItem.sku_ct || '-'}\n- Số lượng: ${selectedItem.slg || '1'}`;
    if (!window.confirm(confirmMsg)) return;

    try {
      await deleteSheetRow(CONFIG.hhbhSheetName, selectedItem.rowIndex);
      showToast('Đã xóa dòng Hàng hoàn thành công!', 'success');
      setIsDrawerOpen(false);
      loadData();
    } catch (err) {
      console.error('Error deleting Hang Hoan row:', err);
      showToast('Lỗi khi xóa: ' + err.message, 'error');
    }
  };

  // Bulk Delete
  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (user?.role === 'kinhdoanh') {
      showToast('Tài khoản KINHDOANH không có quyền xóa.', 'error');
      return;
    }
    const confirmMsg = `Bạn có chắc chắn muốn xóa ${selectedIds.length} dòng Hàng hoàn đã chọn? Hành động này không thể hoàn tác!`;
    if (!window.confirm(confirmMsg)) return;

    try {
      setLoading(true);
      const indicesToDelete = selectedIds
        .map(id => {
          const item = filteredData.find(i => (i.id || i.rowIndex) === id);
          return item ? item.rowIndex : null;
        })
        .filter(Boolean)
        .sort((a, b) => b - a); // Sort descending to safely delete from bottom up

      for (const rowIndex of indicesToDelete) {
        await deleteSheetRow(CONFIG.hhbhSheetName, rowIndex);
      }
      
      showToast(`Đã xóa thành công ${indicesToDelete.length} dòng!`, 'success');
      setSelectedIds([]); // Clear selection after delete
      loadData();
    } catch (err) {
      console.error('Error bulk deleting Hang Hoan rows:', err);
      showToast('Lỗi khi xóa nhiều dòng: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Quick Append via Continuous Scanner
  const handleQuickAppendMvd = async (mvdRaw) => {
    const mvd = (mvdRaw || '').toString().trim();
    if (!mvd) return;

    const udctMatch = udctData.find((item) => (item.mvd || '').toString().trim() === mvd);
    let hoanTraVal = udctMatch ? 'Hoàn' : 'Trả';
    let maGian = udctMatch ? (udctMatch.ma_gian || '').toString().toUpperCase() : '';
    let skuCt = udctMatch ? (udctMatch.id_sp_ct || udctMatch.sku_ct || '').toString().toUpperCase() : '';
    let sku = udctMatch ? (udctMatch.id_sp || udctMatch.sku || '').toString().toUpperCase() : '';
    let slg = udctMatch ? udctMatch.slg_xuat || '1' : '1';
    let tenSp = udctMatch ? udctMatch.ten_sp || '' : '';
    let mdh = udctMatch ? (udctMatch.mdh || '').toString().trim() : '';

    if (skuCt && sanphamData.length) {
      const matchedSp = sanphamData.find((i) => (i.sku_ct || i.sku_con || i.id_sp_ct || '').toString().trim().toUpperCase() === skuCt);
      if (matchedSp) {
        sku = matchedSp.sku || matchedSp.id_sp || sku;
        if (!tenSp) tenSp = matchedSp.ten_sp || matchedSp.ten || '';
      }
    }

    const nowStr = formatDateTimeNow();
    const editorName = user?.name ? `${user.name} (${user.id})` : user?.id || 'User';
    const initGhiChu = `[${nowStr} - ${editorName}] Quét nhanh MVD`;

    const newRow = [
      `${Date.now()}`,
      todayStr,
      mvd,
      '', // mvd_2
      maGian,
      '', '', '', '', // anh 1-4
      sku,
      skuCt,
      slg,
      tenSp,
      initGhiChu,
      '', // tinh_trang
      hoanTraVal,
      '', // sku_slg
      editorName,
      nowStr,
      mvd && maGian ? `${mvd}-${maGian}` : '',
      'KHO',
      '', // lb3
      mdh,
      '', '', '' // dhct, stt, danh_dau
    ];

    try {
      const saved = await appendSheetData(`${CONFIG.hhbhSheetName}!A:A`, [newRow]);
      if (!saved) throw new Error('Google Sheets không xác nhận đã thêm dòng mới.');
      showToast(`Đã thêm MVD: ${mvd}`, 'success');
      loadData();
    } catch (err) {
      console.error('Error quick appending MVD:', err);
      showToast(`Lỗi thêm MVD ${mvd}: ` + err.message, 'error');
    }
  };

  // Helper to get exported data based on selection
  const getExportData = () => {
    if (selectedIds.length === 0) {
      showToast('Vui lòng tích chọn ít nhất 1 dòng để tải Excel!', 'warning');
      return [];
    }
    return filteredData.filter((i) => selectedIds.includes(i.id || i.rowIndex));
  };

  // Excel Export: MVD SKU Tong
  const handleExportSkuTong = () => {
    const dataToExport = getExportData();
    if (!dataToExport.length) return;

    const uniqueKeys = [
      ...new Set(
        dataToExport
          .map((item) => `${(item.ngay_nhan || '').toString().trim()}|${(item.mvd || '').toString().trim()}`)
          .filter((k) => k.split('|')[1])
      ),
    ];

    const headers = ['Ngày nhận', 'MVD', 'MVD 2', 'Mã gian', 'SKU tổng'];
    const rows = uniqueKeys.map((key) => {
      const [ngay, mvd] = key.split('|');
      const info = skuTongMap.get(key) || { ma_gian: '', skuTong: '' };
      const displayNgay = formatYmdToDmy(ngay) || ngay;
      const firstRow = dataToExport.find(
        (item) => (item.ngay_nhan || '').toString().trim() === ngay && (item.mvd || '').toString().trim() === mvd
      ) || {};
      return [displayNgay, mvd, firstRow.mvd_2 || '', info.ma_gian || '', info.skuTong || ''];
    });

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`;
    exportToExcel(`MVD_SKU_Tong_${filters.to || 'TatCa'}_${timeStr}`, 'MVD_SKU_Tong', headers, rows);
    showToast('Đã xuất Excel SKU Tổng thành công!', 'success');
  };

  // Excel Export: Full HH_BH
  const handleExportFull = () => {
    const dataToExport = getExportData();
    if (!dataToExport.length) return;

    const headers = [
      'Ngày nhận', 'MVD', 'MVD 2', 'Mã gian', 'SKU', 'SKU CT', 'SKU tổng', 'SLG', 'Tên SP',
      'Tình trạng', 'Kho', 'Ảnh 1', 'Ảnh 2', 'Ảnh 3', 'Ngày xử lý', 'Ghi chú', 'Trạng thái',
      'SKU-SLG', 'ID NV', 'UDT', 'MVD-Gian', 'LB3', 'ID ĐH', 'ID ĐH CT', 'STT', 'Đánh dấu'
    ];
    const rows = dataToExport.map((item) => {
      const key = `${(item.ngay_nhan || '').trim()}|${(item.mvd || '').trim()}`;
      const skuTong = skuTongMap.get(key)?.skuTong || '';
      return [
        formatYmdToDmy(item.ngay_nhan) || item.ngay_nhan,
        item.mvd || '',
        item.mvd_2 || '',
        item.ma_gian || '',
        item.sku || '',
        item.sku_ct || '',
        skuTong,
        item.slg || '',
        item.ten_sp || '',
        item.tinh_trang || '',
        item.kho || '',
        item.anh_1 || '',
        item.anh_2 || '',
        item.anh_3 || '',
        item.ngay_xly || '',
        item.ghi_chu || '',
        item.trang_thai || '',
        item.sku_slg || '',
        item.id_nv || '',
        item.udt || '',
        item.mvd_gian || '',
        item.lb3 || '',
        item.id_dh || '',
        item.id_dh_ct || '',
        item.stt || '',
        item.danh_dau || '',
      ];
    });

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`;
    exportToExcel(`HH_BH_${filters.to || 'TatCa'}_${timeStr}`, 'HH_BH', headers, rows);
    showToast('Đã xuất Excel Hàng Hoàn thành công!', 'success');
  };

  // Excel Export: MISA
  const handleExportMisa = () => {
    const dataToExport = getExportData();
    if (!dataToExport.length) return;
    const headers = [
      'Hiển thị trên sổ', 'Hình thức bán hàng', 'Phương thức thanh toán', 'Kiêm phiếu xuất kho',
      'Lập kèm hóa đơn', 'Đã lập hóa đơn', 'Ngày hạch toán (*)', 'Ngày chứng từ (*)', 'Số chứng từ (*)',
      'Số phiếu xuất', 'Lý do xuất', 'Số hóa đơn', 'Ngày hóa đơn', 'Mã đơn hàng', 'Mã thống kê',
      'Mã khách hàng', 'Tên khách hàng', 'Địa chỉ', 'Mã số thuế', 'Diễn giải', 'Nộp vào TK',
      'NV bán hàng', 'Mã hàng (*)', 'Tên hàng', 'Hàng khuyến mại', 'TK Tiền/Chi phí/Nợ (*)',
      'TK Doanh thu/Có (*)', 'ĐVT', 'Số lượng', 'Đơn giá sau thuế', 'Đơn giá', 'Thành tiền',
      'Tỷ lệ CK (%)', 'Tiền chiết khấu', 'TK chiết khấu', 'Giá tính thuế XK', '% thuế XK',
      'Tiền thuế XK', 'TK thuế XK', '% thuế GTGT', 'Tiền thuế GTGT', 'TK thuế GTGT',
      'HH không TH trên tờ khai thuế GTGT', 'Kho', 'TK giá vốn', 'TK Kho', 'Đơn giá vốn',
      'Tiền vốn', 'Hàng hóa giữ hộ/bán hộ'
    ];

    const formatDateVN = (input) => {
      if (!input) return '';
      const raw = String(input).split(' ')[0];
      if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) return raw;
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        const [y, m, d] = raw.split('-');
        return `${d}/${m}/${y}`;
      }
      const dt = new Date(input);
      if (isNaN(dt.getTime())) return '';
      const d = String(dt.getDate()).padStart(2, '0');
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const y = dt.getFullYear();
      return `${d}/${m}/${y}`;
    };

    const formatCertDate = (input) => {
      const vn = formatDateVN(input);
      if (!vn) return '';
      const [d, m, y] = vn.split('/');
      return `${d}${m}${String(y).slice(-2)}`;
    };

    const getMisaValue = (item, colName) => {
      const ngayVN = formatDateVN(item.ngay_nhan);
      const certDate = formatCertDate(item.ngay_nhan);

      if (colName === 'Hiển thị trên sổ') return '0';
      if (colName === 'Hình thức bán hàng') return '0';
      if (colName === 'Phương thức thanh toán') return '0';
      if (colName === 'Kiêm phiếu xuất kho') return '1';
      if (colName === 'Lập kèm hóa đơn') return '0';
      if (colName === 'Đã lập hóa đơn') return '0';
      if (colName === 'Ngày hạch toán (*)' || colName === 'Ngày chứng từ (*)') return ngayVN;
      if (colName === 'Số chứng từ (*)' || colName === 'Số phiếu xuất') return item.mvd ? `HH-${item.mvd}-${certDate}` : '';
      if (colName === 'Lý do xuất') return 'Hàng hoàn';
      if (colName === 'Mã đơn hàng') return item.id_dh || '';
      if (colName === 'Mã thống kê') return item.ma_gian || '';
      if (colName === 'Mã khách hàng') return item.ma_gian || '';
      if (colName === 'Tên khách hàng') return item.ma_gian || '';
      if (colName === 'Diễn giải') return `${item.kho || ''} HÀNG HOÀN NGÀY ${ngayVN}`.trim();
      if (colName === 'Mã hàng (*)') return item.sku_ct || item.sku || '';
      if (colName === 'Tên hàng') return item.ten_sp || '';
      if (colName === 'TK Tiền/Chi phí/Nợ (*)') return '131';
      if (colName === 'TK Doanh thu/Có (*)') return '5111';
      if (colName === 'ĐVT') return 'Cái';
      if (colName === 'Số lượng') return item.slg || '';
      if (colName === 'Kho') return item.kho || '';
      if (colName === 'TK giá vốn') return '632';
      if (colName === 'TK Kho') return '1561';
      return '';
    };

    const rows = dataToExport.map((item) => headers.map((h) => getMisaValue(item, h)));
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`;
    exportToExcel(`MISA_HH_BH_${filters.to || 'TatCa'}_${timeStr}`, 'MISA', headers, rows);
    showToast('Đã xuất Excel MISA thành công!', 'success');
  };

  return (
    <div className="space-y-4 flex-1 min-h-0 flex flex-col">
      {/* Top Filter & Toolbar */}
      <HangHoanFilter
        filters={filters}
        setFilters={setFilters}
        khoList={khoList}
        maGianList={maGianList}
        mvdPrefixList={mvdPrefixList}
        skuOptions={skuOptions}
        filterCounts={filterCounts}
        viewMode={viewMode}
        setViewMode={setViewModeAndSave}
        totalCount={filteredData.length}
        selectedCount={selectedIds.length}
        onDeleteSelected={handleDeleteSelected}
        onOpenCreate={handleOpenCreate}
        onStartScanMvd={handleOpenCreateWithScan}
        onScanFilterQr={() => setScannerOpen(true)}
        onExportSkuTong={handleExportSkuTong}
        onExportFull={handleExportFull}
        onExportMisa={handleExportMisa}
        onReload={() => {
          // Tải lại: đưa bộ lọc ngày về hôm nay rồi tải dữ liệu mới
          const today = toYMD(new Date());
          setFilters((prev) => ({ ...prev, from: today, to: today }));
          loadData();
        }}
        loading={loading}
      />

      {otherDaysCount > 0 && (
        <div className="shrink-0 flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-800">
          <span>
            Còn <b>{otherDaysCount.toLocaleString('vi-VN')}</b> dòng khớp "{filters.search.trim()}" ở ngày khác.
          </span>
          <button
            type="button"
            onClick={() => setFilters((prev) => ({ ...prev, from: '', to: '' }))}
            className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white font-bold hover:bg-amber-100"
          >
            Tìm ở mọi ngày
          </button>
        </div>
      )}

      {/* Main View: Table vs Card List */}
      <div className="flex-1 min-h-0 flex flex-col">
        {viewMode === 'card' ? (
          <HangHoanCardList
            data={filteredData}
            skuTongMap={skuTongMap}
            checkNgaySet={checkNgaySet}
            selectedIds={selectedIds}
            setSelectedIds={setSelectedIds}
            onOpenDetail={handleOpenDetail}
            emptyAction={emptyAction}
            onOpenImagePreview={setPreviewImage}
            loading={loading}
          />
        ) : (
          <HangHoanTable
            data={filteredData}
            skuTongMap={skuTongMap}
            checkNgaySet={checkNgaySet}
            selectedIds={selectedIds}
            setSelectedIds={setSelectedIds}
            onOpenDetail={handleOpenDetail}
            emptyAction={emptyAction}
            onOpenImagePreview={setPreviewImage}
            loading={loading}
          />
        )}
      </div>

      
      {/* Floating Action Button (Mobile Only) */}
      <button
        type="button"
        onClick={handleOpenCreate}
        className="sm:hidden fixed bottom-6 right-6 w-14 h-14 bg-indigo-600 text-white rounded-full flex items-center justify-center shadow-2xl hover:bg-indigo-700 active:scale-95 transition-all z-40"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Edit / Create Drawer */}
      <HangHoanDrawer
        isOpen={isDrawerOpen}
        mode={drawerMode}
        initialData={selectedItem}
        sanphamData={sanphamData}
        udctData={udctData}
        hhShopDienData={hhShopDienData}
        hangHoanData={data}
        autoScan={drawerAutoScan}
        onClose={() => {
          setIsDrawerOpen(false);
          setDrawerAutoScan(false);
        }}
        onSave={handleSave}
        onSaveRelated={handleSaveRelated}
        onSaveAndNew={(opts) => handleOpenCreateWithScan(opts)}
        onDelete={handleDelete}
        onCopy={handleCopy}
        onOpenExisting={(item) => {
          setIsDrawerOpen(false);
          setTimeout(() => handleOpenDetail(item), 0);
        }}
        onOpenImagePreview={setPreviewImage}
        onOpenQrScan={(callback) => setDrawerScanCallback(() => callback)}
      />

      {/* Image Preview Modal */}
      <ImagePreviewModal
        isOpen={Boolean(previewImage)}
        imageUrl={previewImage}
        onClose={() => setPreviewImage('')}
      />

      {/* QR Scanner for Search */}
      <QRScannerModal
        isOpen={scannerOpen}
        title="Quét MVD / Barcode để tìm kiếm"
        onClose={() => setScannerOpen(false)}
        onScanSuccess={(val) => {
          setFilters((prev) => ({ ...prev, search: val }));
          setScannerOpen(false);
          showToast(`Đã tìm kiếm theo mã: ${val}`, 'info');
        }}
      />

      {/* QR Scanner for Drawer Form */}
      <QRScannerModal
        isOpen={Boolean(drawerScanCallback)}
        title="Quét mã MVD / Barcode"
        onClose={() => setDrawerScanCallback(null)}
        onScanSuccess={(val) => {
          if (drawerScanCallback) drawerScanCallback(val);
          setDrawerScanCallback(null);
          showToast(`Đã quét mã: ${val}`, 'success');
        }}
      />

      {/* Continuous Scanner Modal */}
      <QRScannerModal
        isOpen={continuousScanOpen}
        title="Quét liên tục MVD hàng hoàn"
        continuous={true}
        onClose={() => setContinuousScanOpen(false)}
        onScanSuccess={(val) => {
          handleQuickAppendMvd(val);
        }}
      />
    </div>
  );
}
