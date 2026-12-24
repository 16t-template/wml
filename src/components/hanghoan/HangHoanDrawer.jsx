import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  X,
  Camera,
  FolderOpen,
  Copy,
  Check,
  Trash2,
  Image as ImageIcon,
  History,
  AlertTriangle,
  Loader2,
  CalendarCheck,
} from 'lucide-react';
import { getTodayYmd, shiftDate, formatYmdToDmy, toYMD } from '../../utils/dateUtils';
import { CONFIG } from '../../config/config';
import { fetchSheetData } from '../../services/googleSheetsApi';
import { uploadImage } from '../../services/imageUploadService';
import CameraCaptureModal from '../common/CameraCaptureModal';

const TINH_TRANG_GOI_Y = ['sd rồi', 'móp', 'tt', 'xem lại đóng nhầm', 'xem lại chưa in'];

/** Gợi ý tình trạng: bấm để thêm vào ô, bấm lại để bỏ. Chọn nhiều thì cách nhau dấu phẩy. */
function TinhTrangGoiY({ value, onChange }) {
  const parts = (value || '').split(',').map((s) => s.trim()).filter(Boolean);
  const has = (s) => parts.some((x) => x.toLowerCase() === s);
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {TINH_TRANG_GOI_Y.map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={has(s)}
          onClick={() => onChange((has(s) ? parts.filter((x) => x.toLowerCase() !== s) : [...parts, s]).join(', '))}
          className={`px-2.5 py-1.5 rounded-lg border text-[11px] ${
            has(s) ? 'bg-blue-50 border-blue-300 text-blue-700 font-bold' : 'bg-white border-slate-200 text-slate-600 font-medium hover:bg-slate-50'
          }`}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

export default function HangHoanDrawer({
  isOpen,
  mode = 'create', // 'create' | 'edit' | 'copy'
  initialData = null,
  onClose,
  onSave,
  onSaveRelated,
  onSaveAndNew,
  onDelete,
  onCopy,
  onOpenExisting,
  sanphamData = [],
  udctData = [],
  hhShopDienData = [],
  hangHoanData = [],
  onOpenQrScan,
  onOpenImagePreview,
  autoScan = false,
}) {
  const { currentUser } = useAuth();
  const toast = useToast();
  const isKinhDoanh = currentUser?.role === 'kinhdoanh';


  // Tự động mở quét mã QR / Barcode khi mở Drawer từ nút "Quét MVD"
  useEffect(() => {
    if (isOpen && autoScan && !autoScanTriggeredRef.current) {
      autoScanTriggeredRef.current = true;
      const timer = setTimeout(() => {
        if (onOpenQrScan) {
          onOpenQrScan((code) => {
            handleMvdChange(code);
          });
        }
      }, 100);
      return () => clearTimeout(timer);
    }
    if (!isOpen) {
      autoScanTriggeredRef.current = false;
    }
  }, [isOpen, autoScan, onOpenQrScan]);

  // Form State
  const [mvd, setMvd] = useState('');
  const [mvd2, setMvd2] = useState('');
  const [maGian, setMaGian] = useState('');
  const [sku, setSku] = useState('');
  const [skuCt, setSkuCt] = useState('');
  const [slg, setSlg] = useState(1);
  const [hoanTra, setHoanTra] = useState('Hoàn');
  const [kho, setKho] = useState('KHO');
  const [tinhTrang, setTinhTrang] = useState('');
  const [tenSp, setTenSp] = useState('');
  const [ngayNhan, setNgayNhan] = useState(getTodayYmd());
  const [mdh, setMdh] = useState('');
  const [anh1, setAnh1] = useState('');
  const [anh2, setAnh2] = useState('');
  const [anh3, setAnh3] = useState('');
  const [uploadingSlots, setUploadingSlots] = useState({ 1: false, 2: false, 3: false });
  const [historyText, setHistoryText] = useState('');
  const [saving, setSaving] = useState(false);
  const [duplicateMvdNotice, setDuplicateMvdNotice] = useState('');
  const [duplicateMvdItems, setDuplicateMvdItems] = useState([]);
  const [cameraModalSlot, setCameraModalSlot] = useState(null);
  const [copiedMvd2, setCopiedMvd2] = useState(false);
  const [relatedEdits, setRelatedEdits] = useState({});
  const [showRelatedMvd, setShowRelatedMvd] = useState(true);
  const autoScanTriggeredRef = useRef(false);

  // Dữ liệu sheet CHECK_NGAY để báo MVD đang nhập "Có" / "Chưa thấy" (giống module Check ngày)
  const [checkNgayRows, setCheckNgayRows] = useState([]);
  const [checkNgayLoading, setCheckNgayLoading] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setCheckNgayLoading(true);
    fetchSheetData(`${CONFIG.checkNgaySheetName}!A:F`)
      .then((data) => {
        if (cancelled || !data || data.length <= 1) return;
        const headers = data[0].map((h) => (h || '').toString().trim().toLowerCase());
        const col = (names, fb) => {
          const i = headers.findIndex((h) => names.includes(h));
          return i >= 0 ? i : fb;
        };
        const iNgay = col(['ngày', 'ngay', 'date'], 1);
        const iMvd = col(['mvd trả', 'mvd tra', 'mvd_tra', 'mvd'], 2);
        const iMdh = col(['mdh trả', 'mdh tra', 'mdh_tra', 'mdh'], 3);
        const iTenGian = col(['ten gian', 'tên gian', 'ten_gian'], 4);
        const iMaGian = col(['mã gian', 'ma gian', 'ma_gian'], 5);
        const str = (v) => (v ?? '').toString().trim();
        setCheckNgayRows(
          data.slice(1).map((r) => ({
            ngay: str(r[iNgay]),
            mvd: str(r[iMvd]).toUpperCase(),
            mdh: str(r[iMdh]).toUpperCase(),
            ten_gian: str(r[iTenGian]),
            ma_gian: str(r[iMaGian]),
          }))
        );
      })
      .catch((err) => console.warn('Không tải được CHECK_NGAY:', err))
      .finally(() => {
        if (!cancelled) setCheckNgayLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const relatedMvdItems = useMemo(() => {
    if (mode !== 'edit' || !mvd) return [];
    const key = mvd.toString().replace(/[\r\n\t]/g, '').trim().toUpperCase();
    return hangHoanData.filter((item) => {
      const itemKey = (item.mvd || '').toString().replace(/[\r\n\t]/g, '').trim().toUpperCase();
      return itemKey === key && item.rowIndex !== initialData?.rowIndex;
    });
  }, [mode, mvd, hangHoanData, initialData]);

  useEffect(() => {
    setRelatedEdits(Object.fromEntries(relatedMvdItems.map((item) => [item.rowIndex, {
      sku_ct: item.sku_ct || '', sku: item.sku || '', slg: item.slg || '1',
      tinh_trang: item.tinh_trang || '', ten_sp: item.ten_sp || '',
      trang_thai: item.trang_thai || 'Hoàn', kho: item.kho || 'KHO',
    }])));
  }, [relatedMvdItems]);

  const handleCopyMvd2 = async () => {
    const val = (mvd2 || '').trim().replace(/[\r\n\t]/g, '');
    if (!val) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(val);
      } else {
        const el = document.createElement('textarea');
        el.value = val;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.focus();
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedMvd2(true);
      toast.success(`Đã sao chép MVD 2: ${val}`, { autoClose: 1500 });
      setTimeout(() => setCopiedMvd2(false), 1800);
    } catch (e) {
      toast.error('Không thể sao chép MVD 2');
    }
  };

  // Refs cho các input chụp ảnh và chọn file của từng slot
  const cameraInputRef1 = useRef(null);
  const cameraInputRef2 = useRef(null);
  const cameraInputRef3 = useRef(null);
  const fileInputRef1 = useRef(null);
  const fileInputRef2 = useRef(null);
  const fileInputRef3 = useRef(null);

  const cameraInputRefs = useMemo(() => ({
    1: cameraInputRef1,
    2: cameraInputRef2,
    3: cameraInputRef3,
  }), []);

  const fileInputRefs = useMemo(() => ({
    1: fileInputRef1,
    2: fileInputRef2,
    3: fileInputRef3,
  }), []);

  // Kích hoạt camera: trên mobile tự mở camera native, trên desktop mở webcam modal
  const handleTriggerCamera = (slot) => {
    const isMobile =
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints && navigator.maxTouchPoints > 2);

    if (isMobile) {
      cameraInputRefs[slot]?.current?.click();
    } else {
      setCameraModalSlot(slot);
    }
  };

  // Kích hoạt chọn từ tệp / thư viện ảnh
  const handleTriggerFile = (slot) => {
    fileInputRefs[slot]?.current?.click();
  };

  // Suggestions state
  const [skuCtSuggestions, setSkuCtSuggestions] = useState([]);
  const [skuCtFirstChar, setSkuCtFirstChar] = useState('');
  const [mvdSuggestions, setMvdSuggestions] = useState([]);
  const [mvd2Suggestions, setMvd2Suggestions] = useState([]);
  const [mdhSuggestions, setMdhSuggestions] = useState([]);
  const [maGianSuggestions, setMaGianSuggestions] = useState([]);
  const [maGianSkuCtSuggestions, setMaGianSkuCtSuggestions] = useState([]);

  const uniqueMaGianList = React.useMemo(() => {
    return [...new Set([
      ...udctData.map(i => (i.ma_gian || '').trim()),
      ...checkNgayRows.map(i => (i.ma_gian || '').trim()),
    ].filter(Boolean))].sort();
  }, [udctData, checkNgayRows]);

  // Hàm tìm kiếm gợi ý SKU CT dùng chung cho cả ô SKU CT và ô Mã gian (Hỗ trợ lọc lớp 2 theo ký tự đầu)
  const searchSkuCtMatches = useCallback((query, firstChar = '') => {
    const q = (query || '').trim().toLowerCase();
    const prefix = (firstChar || '').trim().toLowerCase();
    if (!q && !prefix) return [];

    const allMatches = [];
    const seen = new Set();
    
    // 1. Tìm trong sanphamData (Master catalog từ DS_SP - Nguồn chuẩn nhất)
    for (const s of sanphamData) {
      const realSkuCt = (s.sku_ct || s.sku_con || s.id_sp_ct || '').trim();
      // SKU CT bắt buộc phải có độ dài > 5 ký tự (mã cha <= 5 ký tự)
      if (!realSkuCt || realSkuCt.length <= 5) continue;

      const ct = realSkuCt.toLowerCase();
      const main = (s.sku || s.id_sp || '').toLowerCase();
      const name = (s.ten_sp || s.ten || '').toLowerCase();

      // Lọc lớp 2: Nếu có điền ký tự đầu tiên, bắt buộc SKU CT phải bắt đầu bằng ký tự đó
      if (prefix && !ct.startsWith(prefix)) continue;

      // Lọc lớp 1: Nếu có từ khóa tìm kiếm, phải khớp mã hoặc tên SP
      const matchQuery = !q || ct.includes(q) || main.includes(q) || name.includes(q);
      
      if (matchQuery) {
        const key = realSkuCt.toUpperCase();
        if (!seen.has(key)) {
          seen.add(key);
          const parentSku = (s.sku && s.sku.length <= 5)
            ? s.sku
            : (s.id_sp && s.id_sp.length <= 5)
              ? s.id_sp
              : (realSkuCt.includes('-') ? realSkuCt.split('-')[0] : realSkuCt.substring(0, 4));

          allMatches.push({
            sku_ct: realSkuCt,
            sku: parentSku,
            ten_sp: s.ten_sp || s.ten || ''
          });
        }
      }
    }

    // 2. Tìm thêm trong udctData (Lịch sử đơn xuất gần nhất)
    for (let i = udctData.length - 1; i >= 0; i--) {
      const item = udctData[i];
      const realSkuCt = (item.sku_ct || item.id_sp_ct || '').trim();
      // SKU CT bắt buộc phải có độ dài > 5 ký tự
      if (!realSkuCt || realSkuCt.length <= 5) continue;
      
      const key = realSkuCt.toUpperCase();
      if (seen.has(key)) continue;

      const ct = realSkuCt.toLowerCase();
      const main = (item.id_sp || item.sku || item.sku_shop_up || '').toLowerCase();
      const name = (item.ten_sp || '').toLowerCase();

      // Lọc lớp 2: Nếu có điền ký tự đầu tiên, bắt buộc SKU CT phải bắt đầu bằng ký tự đó
      if (prefix && !ct.startsWith(prefix)) continue;

      // Lọc lớp 1: Nếu có từ khóa tìm kiếm, phải khớp mã hoặc tên SP
      const matchQuery = !q || ct.includes(q) || main.includes(q) || name.includes(q);
      
      if (matchQuery) {
        seen.add(key);
        // Ưu tiên lấy tên chuẩn và mã cha từ sanphamData nếu tồn tại
        const sp = sanphamData.find(s => (s.sku_ct || s.sku_con || s.id_sp_ct || '').toUpperCase() === key);
        const parentSku = (sp?.sku && sp.sku.length <= 5)
          ? sp.sku
          : (sp?.id_sp && sp.id_sp.length <= 5)
            ? sp.id_sp
            : (item.id_sp && item.id_sp.length <= 5)
              ? item.id_sp
              : (item.sku && item.sku.length <= 5)
                ? item.sku
                : (realSkuCt.includes('-') ? realSkuCt.split('-')[0] : realSkuCt.substring(0, 4));

        allMatches.push({
          sku_ct: realSkuCt,
          sku: parentSku,
          ten_sp: sp?.ten_sp || sp?.ten || item.ten_sp || ''
        });
      }
    }

    // Sắp xếp gợi ý theo thứ tự Z-A
    allMatches.sort((a, b) => (b.sku_ct || '').localeCompare(a.sku_ct || ''));

    return allMatches.slice(0, 30);
  }, [sanphamData, udctData, hhShopDienData, checkNgayRows]);

  const selectSkuCtFromMaGian = (item) => {
    const chosenSkuCt = item.sku_ct || item.id_sp_ct || '';
    setSkuCt(chosenSkuCt);
    const chosenSku = (item.sku && item.sku.length <= 5)
      ? item.sku
      : (item.id_sp && item.id_sp.length <= 5)
        ? item.id_sp
        : (chosenSkuCt.includes('-') ? chosenSkuCt.split('-')[0] : chosenSkuCt.substring(0, 4));
    if (chosenSku) {
      setSku(chosenSku);
    }
    if (item.ten_sp) setTenSp(item.ten_sp);
    setMaGian('');
    setMaGianSuggestions([]);
    setMaGianSkuCtSuggestions([]);
    setSkuCtSuggestions([]);
    setSkuCtFirstChar('');
    toast.info(`💡 Đã điền SKU CT: ${chosenSkuCt} (${chosenSku})`, { autoClose: 2000 });
  };

  const handleMaGianInput = (val) => {
    setMaGian(val);
    const raw = (val || '').trim();

    if (!raw) {
      setMaGianSuggestions(uniqueMaGianList.slice(0, 20));
      setMaGianSkuCtSuggestions([]);
      return;
    }

    // Yêu cầu: "ở ô mã gian tôi điền > 3 ký tự sẽ hiện gợi ý sku ct. ấn sẽ điền vào sku ct"
    if (raw.length > 3) {
      setMaGianSuggestions([]);
      const matches = searchSkuCtMatches(raw, skuCtFirstChar);
      setMaGianSkuCtSuggestions(matches);
      return;
    }

    // Nếu gõ <= 3 ký tự: tìm kiếm danh sách Mã gian
    setMaGianSkuCtSuggestions([]);
    const q = raw.toLowerCase();
    const matches = uniqueMaGianList.filter(m => m.toLowerCase().includes(q));
    setMaGianSuggestions(matches.slice(0, 20));
  };

  const handleMaGianBlur = () => {
    // Để trống để không ghi đè khi bấm vào gợi ý
  };



  // Tự động điền dữ liệu khi UD_CT được load hoặc khi MVD/MVD2/MDH thay đổi
  useEffect(() => {
    if (mode !== 'create' || !isOpen) return;

    const findMatch = (val) => {
      if (!val) return null;
      const cleanVal = val.trim().toLowerCase();
      if (!cleanVal) return null;
      // Duyệt ngược để lấy đơn mới nhất
      for (let i = udctData.length - 1; i >= 0; i--) {
        const u = udctData[i];
        const mvdVal = (u.mvd || '').trim().toLowerCase();
        const mdhVal = (u.mdh || '').trim().toLowerCase();
        if ((mvdVal === cleanVal && cleanVal !== '') || (mdhVal === cleanVal && cleanVal !== '')) {
          return u;
        }
      }
      return null;
    };

    let match = null;
    let field = '';
    
    // Ưu tiên MVD -> MVD2 -> MDH
    if (mvd) {
      match = findMatch(mvd);
      field = 'mvd';
    }
    if (!match && mvd2) {
      match = findMatch(mvd2);
      field = 'mvd2';
    }
    if (!match && mdh) {
      match = findMatch(mdh);
      field = 'mdh';
    }

    // Phân loại theo nguồn: khớp UD_CT là Hoàn; không khớp UD_CT là Trả.
    const matchedUdct = Boolean(match);
    if (mvd) setHoanTra(matchedUdct ? 'Hoàn' : 'Trả');

    // Nếu không có trong UD_CT, đối chiếu MVD chính với cột MVD Hoàn của HH Shop điền.
    // Ánh xạ: Mã gian -> Mã gian, SKU chi tiết -> SKU Shop,
    // MVD 2 -> Mã vận đơn, Mã đơn hàng -> Mã đơn hàng.
    if (!match && mvd && hhShopDienData.length > 0) {
      const cleanMvd = mvd.replace(/[\r\n\t]/g, '').trim().toUpperCase();
      match = [...hhShopDienData].reverse().find((item) => {
        const mvdHoan = (item.mvd_tra || '').replace(/[\r\n\t]/g, '').trim().toUpperCase();
        return mvdHoan && mvdHoan === cleanMvd;
      });
      if (match) {
        if (match.ma_gian) setMaGian(match.ma_gian);
        if (match.sku_tra || match.sku) {
          const shopSkuCt = (match.sku_tra || match.sku).toString().trim().toUpperCase();
          setSkuCt(shopSkuCt);
          setSku(shopSkuCt.includes('-') ? shopSkuCt.split('-')[0] : shopSkuCt.substring(0, 4));
        }
        if (match.ten_sp) setTenSp(match.ten_sp);
        if (match.mvd) setMvd2(match.mvd);
        if (match.mdh) setMdh(match.mdh);
      }
    }

    // Không có ở UD_CT và HH Shop điền -> tìm MVD trong CHECK_NGAY (cột MVD trả).
    // Có thì CHỈ điền Mã gian (cột Mã gian, trống thì lấy mã trong ngoặc của Tên gian).
    if (!match && mvd && checkNgayRows.length > 0) {
      const cleanMvd = mvd.replace(/[\r\n\t]/g, '').trim().toUpperCase();
      const ck = [...checkNgayRows].reverse().find((r) => r.mvd === cleanMvd);
      if (ck) {
        const mg = (ck.ma_gian || '').trim().toUpperCase();
        const fromTen = (ck.ten_gian || '').match(/\(([A-Za-z0-9]{2,6})\)\s*$/);
        const gian = mg && mg !== '-' ? mg : fromTen ? fromTen[1].toUpperCase() : '';
        if (gian && !maGian) setMaGian(gian);
      }
    }

    if (match) {
      if (match.ma_gian) setMaGian(match.ma_gian);
      if (field !== 'mdh' && match.mdh) setMdh(match.mdh);
      if (field === 'mdh' && match.mvd && !mvd2) setMvd2(match.mvd);
      
      const skuCtVal = match.id_sp_ct || match.sku_ct || '';
      let finalSku = match.id_sp || match.sku || (skuCtVal ? (skuCtVal.includes('-') ? skuCtVal.split('-')[0] : skuCtVal.substring(0, 4)) : '');
      let finalTenSp = match.ten_sp || '';
      
      if (skuCtVal && sanphamData.length) {
        const sp = sanphamData.find((s) => (s.sku_ct || s.id_sp_ct || s.sku_con || '').toLowerCase() === skuCtVal.toLowerCase());
        if (sp) {
          finalSku = sp.sku || sp.id_sp || finalSku;
          finalTenSp = sp.ten_sp || sp.ten || finalTenSp;
        }
      }
      
      if (!skuCt && skuCtVal) setSkuCt(skuCtVal);
      if (!sku && finalSku) setSku(finalSku);
      if (!tenSp && finalTenSp) setTenSp(finalTenSp);
      if (slg === 1 && (match.slg_xuat || match.so_luong)) setSlg(parseFloat(match.slg_xuat || match.so_luong) || 1);
    }
  }, [udctData, hhShopDienData, checkNgayRows, isOpen, mvd, mvd2, mdh, mode]);

  useEffect(() => {
    if (!skuCt) {
      setTenSp('');
    } else {
      const cleanCt = skuCt.trim().toLowerCase();
      let sp = sanphamData.find(s => (s.sku_ct || s.id_sp_ct || s.sku_con || '').toLowerCase() === cleanCt);
      if (sp && (sp.ten_sp || sp.ten)) {
        setTenSp(sp.ten_sp || sp.ten);
      } else {
        let u = udctData.find(u => (u.sku_ct || u.id_sp_ct || '').toLowerCase() === cleanCt && u.ten_sp);
        if (u) {
          setTenSp(u.ten_sp);
        }
      }
    }
  }, [skuCt, sanphamData, udctData]);

  // Viewport keyboard sync ref
  const drawerRef = useRef(null);
  const maGianRef = useRef(null);
  const skuCtRowRef = useRef(null);
  const skuCtInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      if (mode === 'edit' || mode === 'copy') {
        // Giữ nguyên toàn bộ thông tin đơn hàng (MVD, MVD 2, Mã gian, MDH, Tình trạng, Kho, Ngày nhận, Ảnh...)
        setMvd(initialData.mvd || '');
        setMvd2(initialData.mvd_2 || '');
        setMaGian(initialData.ma_gian || '');
        // Chỉ xóa SKU này thôi để người dùng nhập mã mới
        setSku(mode === 'copy' ? '' : initialData.sku || '');
        setSkuCt(mode === 'copy' ? '' : initialData.sku_ct || '');
        setSkuCtFirstChar('');
        setSlg(mode === 'copy' ? 1 : (parseFloat(initialData.slg) || 1));
        setHoanTra(initialData.trang_thai || 'Hoàn');
        setKho(initialData.kho || 'KHO');
        setTinhTrang(initialData.tinh_trang || '');
        setTenSp(mode === 'copy' ? '' : initialData.ten_sp || '');
        setNgayNhan(initialData.ngay_nhan || getTodayYmd());
        setMdh(initialData.id_dh || '');
        setAnh1(initialData.anh_1 || '');
        setAnh2(initialData.anh_2 || '');
        setAnh3(initialData.anh_3 || '');
        setHistoryText('');
        if (mode === 'copy') {
          setTimeout(() => {
            skuCtInputRef.current?.focus();
          }, 150);
        }
      } else {
        // mode === 'create'
        setMvd(initialData?.mvd || '');
        setMvd2(initialData?.mvd_2 || '');
        setMaGian(initialData?.ma_gian || '');
        setSku(initialData?.sku || '');
        setSkuCt(initialData?.sku_ct || '');
        setSlg(parseFloat(initialData?.slg) || 1);
        setHoanTra(initialData?.trang_thai || 'Hoàn');
        setKho(initialData?.kho || 'KHO');
        setTinhTrang(initialData?.tinh_trang || '');
        setTenSp(initialData?.ten_sp || '');
        setNgayNhan(initialData?.ngay_nhan || getTodayYmd());
        setMdh(initialData?.id_dh || '');
        setAnh1(initialData?.anh_1 || '');
        setAnh2(initialData?.anh_2 || '');
        setAnh3(initialData?.anh_3 || '');
        setHistoryText('');
      }

      setDuplicateMvdNotice('');
      setDuplicateMvdItems([]);
      setSkuCtSuggestions([]);
      setSkuCtFirstChar('');
      setMvdSuggestions([]);
      setMvd2Suggestions([]);
      setMdhSuggestions([]);
      setShowRelatedMvd(true);
    }
  }, [isOpen, initialData, mode]);

  // Mobile virtual keyboard resize sync
  useEffect(() => {
    if (!isOpen) return;

    const handleResize = () => {
      if (drawerRef.current) {
        // adjust height dynamically to fill visual viewport (useful when keyboard is open)
        drawerRef.current.style.height = `${window.visualViewport.height}px`;
      }
    };

    window.visualViewport?.addEventListener('resize', handleResize);
    handleResize();

    return () => {
      window.visualViewport?.removeEventListener('resize', handleResize);
      if (drawerRef.current) {
        drawerRef.current.style.height = '100%';
      }
    };
  }, [isOpen]);

  // Click outside to close Ma Gian suggestions
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (maGianRef.current && !maGianRef.current.contains(e.target)) {
        setMaGianSuggestions([]);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen]);




  const getSmartSuggestions = (text, currentMaGian) => {
    const q = text.trim().toLowerCase();
    if (!q) return [];
    
    const mg = (currentMaGian || '').trim().toLowerCase();
    
    // Chuẩn hóa HH Shop điền về cùng cấu trúc gợi ý với UD_CT.
    // Ở đây MVD chính là MVD Hoàn; MVD gốc được giữ ở mvd_2.
    const shopSuggestions = hhShopDienData.map(item => ({
      ...item,
      mvd: item.mvd_tra || '',
      mvd_2: item.mvd || '',
      sku_ct: item.sku_tra || item.sku || '',
      id_sp_ct: item.sku_tra || item.sku || '',
      id_sp: item.sku || '',
      sku: item.sku || '',
      so_luong: item.sl || '1',
    }));

    const checkNgaySuggestions = checkNgayRows.map(item => ({
      ...item,
      _suggestionSource: 'check_ngay',
      mvd: item.mvd || '',
      mdh: item.mdh || '',
      ma_gian: item.ma_gian || '',
      ten_gian: item.ten_gian || '',
    }));

    const udctSuggestions = udctData.map(item => ({
      ...item,
      _suggestionSource: 'up_don_ct',
    }));
    const allData = [...udctSuggestions, ...shopSuggestions, ...checkNgaySuggestions];

    // Nếu gõ chính mã gian vào ô tìm kiếm, trả về các đơn của gian đó (giới hạn 15)
    if (mg && q === mg) {
      return allData
        .filter(item => (item.ma_gian || '').trim().toLowerCase() === mg)
        .reverse()
        .slice(0, 15);
    }
    
    // Tìm các dòng chứa q trong MVD hoặc MDH
    const allMatches = allData.filter(item => {
       const mvdStr = (item.mvd || '').toLowerCase();
       const mdhStr = (item.mdh || '').toLowerCase();
       return mvdStr.includes(q) || mdhStr.includes(q);
    });
      
    // Ưu tiên dòng có ma_gian khớp với currentMaGian
    if (mg) {
      const strictMatches = allMatches.filter(item => (item.ma_gian || '').trim().toLowerCase() === mg);
      if (strictMatches.length > 0) {
        return strictMatches.reverse().slice(0, 15);
      }
    }
    
    // Nếu không khớp gian nào hoặc chưa nhập gian, trả về tất cả
    return allMatches.reverse().slice(0, 15);
  };

  const handleSelectRichSuggestion = (item, targetField) => {
    if (targetField === 'mvd') {
      setMvd(item.mvd || item.mdh || '');
      if (item.mvd_2) setMvd2(item.mvd_2);
      checkDuplicateNotice((item.mvd || item.mdh || '').trim());
    } else if (targetField === 'mvd2') {
      setMvd2(item.mvd || item.mdh || '');
    } else if (targetField === 'mdh') {
      setMdh(item.mdh || item.mvd || '');
      if (item.mvd) {
        setMvd2(item.mvd);
      }
    }
    
    if (mode === 'create') {
      if (item.ma_gian) setMaGian(item.ma_gian);
      if (targetField !== 'mdh' && item.mdh) setMdh(item.mdh);
      
      const skuCtVal = item.id_sp_ct || item.sku_ct || '';
      let finalSku = item.mvd_2
        ? (skuCtVal ? (skuCtVal.includes('-') ? skuCtVal.split('-')[0] : skuCtVal.substring(0, 4)) : '')
        : (item.id_sp || item.sku || (skuCtVal ? (skuCtVal.includes('-') ? skuCtVal.split('-')[0] : skuCtVal.substring(0, 4)) : ''));
      let finalTenSp = item.ten_sp || '';
      
      if (skuCtVal && sanphamData.length) {
        const sp = sanphamData.find((s) => (s.sku_ct || s.id_sp_ct || s.sku_con || '').toLowerCase() === skuCtVal.toLowerCase());
        if (sp) {
          finalSku = sp.sku || sp.id_sp || finalSku;
          finalTenSp = sp.ten_sp || sp.ten || finalTenSp;
        }
      }
      
      if (skuCtVal) setSkuCt(skuCtVal);
      if (finalSku) setSku(finalSku);
      if (finalTenSp) setTenSp(finalTenSp);
      if (item.slg_xuat || item.so_luong) setSlg(parseFloat(item.slg_xuat || item.so_luong) || 1);
    }
    
    setMvdSuggestions([]);
    setMvd2Suggestions([]);
    setMdhSuggestions([]);
  };

  const renderSuggestionItem = (item, type, index) => {
    const isMdhInput = type === 'mdh';
    const mainCode = isMdhInput ? (item.mdh || item.mvd || '-') : (item.mvd || item.mdh || '-');
    const subCode = isMdhInput 
      ? (item.mvd ? `MVD: ${item.mvd}` : '') 
      : (item.mdh ? `MDH: ${item.mdh}` : '');
    const slg = item.slg_xuat || item.so_luong || '1';
    const skuDisplay = item.id_sp_ct || item.id_sp || '';
    const sourceLabel = item._suggestionSource === 'check_ngay'
      ? `CHECK NGÀY${item.ngay ? `: ${item.ngay}` : ''}`
      : item._suggestionSource === 'up_don_ct' ? 'UP ĐƠN CT' : '';
    const sourceClass = item._suggestionSource === 'check_ngay' ? 'text-amber-700 bg-amber-50 border-amber-200' : 'text-indigo-700 bg-indigo-50 border-indigo-200';

    return (
      <div
        key={index}
        onClick={() => handleSelectRichSuggestion(item, type)}
        className="px-3 py-2 border-b border-slate-100 last:border-0 hover:bg-blue-50/70 active:bg-blue-100/70 cursor-pointer transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
            <span className="font-bold text-slate-900 text-xs break-all">{mainCode}</span>
            {subCode && (
              <span className="text-[10px] text-blue-600 bg-blue-50 border border-blue-200/60 px-1.5 py-0.5 rounded font-medium shrink-0">
                {subCode}
              </span>
            )}
          </div>
          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/60 px-1.5 py-0.5 rounded shrink-0">
            SL: {slg}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-1 truncate">
          {item.ma_gian && <span className="font-semibold text-slate-700 shrink-0">{item.ma_gian}</span>}
          {sourceLabel && <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${sourceClass}`}>{sourceLabel}</span>}
          {item.ma_gian && skuDisplay && <span className="text-slate-300">•</span>}
          {skuDisplay && <span className="text-indigo-600 font-medium shrink-0">{skuDisplay}</span>}
          {item.ten_sp && <span className="text-slate-300">•</span>}
          {item.ten_sp && <span className="truncate text-slate-600" title={item.ten_sp}>{item.ten_sp}</span>}
        </div>
      </div>
    );
  };

  const handleMvdChange = (val) => {
    setMvd(val);
    const cleanVal = val.trim();
    if (!cleanVal) {
      setDuplicateMvdNotice('');
      setMvdSuggestions([]);
      return;
    }
    setMvdSuggestions(getSmartSuggestions(val, maGian));
    checkDuplicateNotice(cleanVal);

  };

  const handleMvd2Input = (val) => {
    setMvd2(val);
    setMvd2Suggestions(getSmartSuggestions(val, maGian));

  };

  const handleMdhInput = (val) => {
    setMdh(val);
    setMdhSuggestions(getSmartSuggestions(val, maGian));

  };

  const checkDuplicateNotice = (val) => {
    const duplicates = hangHoanData.filter(item => {
      const isDuplicateMvd = (item.mvd || '').toString().trim() === val || (item.mvd_2 || '').toString().trim() === val;
      if (!isDuplicateMvd) return false;
      if (mode === 'edit' && initialData && item.rowIndex === initialData.rowIndex) {
        return false;
      }
      return true;
    });

    if (duplicates.length > 0) {
      setDuplicateMvdNotice(`MVD đã có ${duplicates.length} dòng trong Hàng hoàn`);
      setDuplicateMvdItems(duplicates);
    } else {
      setDuplicateMvdNotice('');
      setDuplicateMvdItems([]);
    }
  };

  const handleSkuCtInput = (val) => {
    setSkuCt(val);
    if (val) {
      const guessed = val.includes('-') ? val.split('-')[0] : (val.length <= 4 ? val : val.substring(0, 4));
      setSku(guessed);
    } else {
      setSku('');
    }

    const q = val.trim().toLowerCase();
    const prefix = (skuCtFirstChar || '').trim().toLowerCase();
    if (!q && !prefix) {
      setSkuCtSuggestions([]);
      return;
    }

    const matches = searchSkuCtMatches(q, skuCtFirstChar);
    setSkuCtSuggestions(matches);
  };

  // Xử lý khi điền ký tự đầu tiên để lọc lớp 2 cho SKU CT
  const handleSkuCtFirstCharInput = (val) => {
    const clean = val.trim().toUpperCase();
    setSkuCtFirstChar(clean);

    const rawMaGian = (maGian || '').trim();
    const rawSkuCt = (skuCt || '').trim();

    // Nếu đang mở tìm SKU CT từ ô Mã gian (> 3 ký tự), lọc lớp 2 luôn cho danh sách đó
    if (rawMaGian.length > 3) {
      setMaGianSkuCtSuggestions(searchSkuCtMatches(rawMaGian, clean));
      if (!rawSkuCt) {
        return;
      }
    }

    if (!rawSkuCt && !clean) {
      setSkuCtSuggestions([]);
      return;
    }

    let matches = searchSkuCtMatches(rawSkuCt, clean);
    // Nếu ô SKU CT đang chứa 1 mã đầy đủ cũ (VD: Z069-MT-00) và người dùng gõ ký tự đầu khác, tìm theo ký tự đầu mới
    if (matches.length === 0 && clean && rawSkuCt.length >= 8 && rawSkuCt.includes('-')) {
      matches = searchSkuCtMatches('', clean);
    }
    setSkuCtSuggestions(matches);
  };

  const selectSkuCt = (item) => {
    const chosenSkuCt = item.sku_ct || item.id_sp_ct || '';
    setSkuCt(chosenSkuCt);
    const chosenSku = (item.sku && item.sku.length <= 5)
      ? item.sku
      : (item.id_sp && item.id_sp.length <= 5)
        ? item.id_sp
        : (chosenSkuCt.includes('-') ? chosenSkuCt.split('-')[0] : chosenSkuCt.substring(0, 4));
    if (chosenSku) {
      setSku(chosenSku);
    }
    if (item.ten_sp) setTenSp(item.ten_sp);
    setSkuCtSuggestions([]);
    setSkuCtFirstChar('');
  };

  // Image Upload handler (Nén ảnh client + tải lên Telegram / Catbox)
  const handleImageUpload = async (eOrFile, slot) => {
    let file = null;
    if (eOrFile instanceof File || eOrFile instanceof Blob) {
      file = eOrFile;
    } else if (eOrFile?.target?.files?.[0]) {
      file = eOrFile.target.files[0];
      eOrFile.target.value = '';
    }
    if (!file) return;

    // Reset input refs nếu có
    if (cameraInputRefs[slot]?.current) cameraInputRefs[slot].current.value = '';
    if (fileInputRefs[slot]?.current) fileInputRefs[slot].current.value = '';

    // Tạo preview ngay lập tức trên giao diện để người dùng không phải chờ
    const localPreview = URL.createObjectURL(file);
    if (slot === 1) setAnh1(localPreview);
    if (slot === 2) setAnh2(localPreview);
    if (slot === 3) setAnh3(localPreview);

    setUploadingSlots((prev) => ({ ...prev, [slot]: true }));

    try {
      const caption = `Hàng hoàn | MVD: ${mvd || 'Chưa rõ'} | Gian: ${maGian || 'Chưa rõ'} | SKU: ${skuCt || sku || 'Chưa rõ'}`;
      const cloudUrl = await uploadImage(file, { caption });
      if (cloudUrl) {
        if (slot === 1) setAnh1(cloudUrl);
        if (slot === 2) setAnh2(cloudUrl);
        if (slot === 3) setAnh3(cloudUrl);
      }
    } catch (err) {
      console.error('Lỗi tải ảnh:', err);
      toast.warning('Tải ảnh cloud gặp sự cố, tạm lưu ảnh nén.');
    } finally {
      setUploadingSlots((prev) => ({ ...prev, [slot]: false }));
    }
  };

  // So MVD / MVD 2 / MDH đang nhập với cột MVD trả, MDH trả của CHECK_NGAY
  const checkNgayResult = useMemo(() => {
    const keys = [mvd, mvd2, mdh].map((v) => (v || '').trim().toUpperCase()).filter((v) => v.length >= 4);
    if (keys.length === 0) return null;
    if (checkNgayLoading && checkNgayRows.length === 0) return { loading: true, matches: [] };
    const matches = checkNgayRows.filter((r) => keys.includes(r.mvd) || (r.mdh && keys.includes(r.mdh)));
    return { loading: false, matches };
  }, [mvd, mvd2, mdh, checkNgayRows, checkNgayLoading]);

  const handleSubmit = async (e, { reopen = false } = {}) => {
    e?.preventDefault?.();
    if (uploadingSlots[1] || uploadingSlots[2] || uploadingSlots[3]) {
      toast.warning('Ảnh đang được tải lên, vui lòng chờ trong giây lát...');
      return;
    }
    if (!mvd.trim()) {
      toast.warning('Vui lòng nhập Mã vận đơn (MVD)');
      return;
    }

    let finalMaGian = maGian.trim().toUpperCase();
    let finalSkuCt = skuCt.trim().toUpperCase();
    let finalSku = sku.trim().toUpperCase();
    let finalTenSp = tenSp.trim();

    // Tự động nhận diện và hoán đổi nếu điền nhầm giữa Mã gian và SKU CT:
    // 1. Mã gian bị điền nhầm SKU CT (> 5 ký tự hoặc chứa '-')
    if ((finalMaGian.length > 5 || finalMaGian.includes('-')) && (finalSkuCt.length <= 4 || !finalSkuCt)) {
      const temp = finalMaGian;
      finalMaGian = (finalSkuCt.length === 3 && !finalSkuCt.includes('-')) ? finalSkuCt : '';
      finalSkuCt = temp;
    }
    // 2. SKU CT bị điền nhầm Mã gian (3 ký tự không chứa '-')
    else if ((finalSkuCt.length === 3 && !finalSkuCt.includes('-')) && (!finalMaGian || finalMaGian.length > 5)) {
      if (!finalMaGian) {
        finalMaGian = finalSkuCt;
        finalSkuCt = '';
      }
    }

    // Đảm bảo nếu SKU CT có giá trị thì tự động bù mã cha và tên sản phẩm nếu còn thiếu
    if (finalSkuCt) {
      if (!finalSku) {
        finalSku = finalSkuCt.includes('-') ? finalSkuCt.split('-')[0] : (finalSkuCt.length <= 5 ? finalSkuCt : finalSkuCt.substring(0, 4));
      }
      if (!finalTenSp) {
        const sp = sanphamData.find(s => (s.sku_ct || s.sku_con || s.id_sp_ct || '').toUpperCase() === finalSkuCt);
        if (sp) {
          finalTenSp = sp.ten_sp || sp.ten || '';
          if (sp.sku || sp.id_sp) finalSku = sp.sku || sp.id_sp;
        }
      }
    }

    setSaving(true);
    try {
      const payload = {
        id: initialData?.id || `HH-${Date.now()}`,
        rowIndex: initialData?.rowIndex || null,
        ngay_nhan: ngayNhan,
        mvd: mvd.trim(),
        mvd_2: mvd2.trim(),
        ma_gian: finalMaGian,
        sku: finalSku,
        sku_ct: finalSkuCt,
        slg: slg,
        ten_sp: finalTenSp,
        kho: kho,
        tinh_trang: tinhTrang.trim(),
        trang_thai: hoanTra,
        anh_1: anh1,
        anh_2: anh2,
        anh_3: anh3,
        id_dh: mdh.trim(),
        ghi_chu: historyText,
      };

      const ok = await onSave(payload, mode);
      if (mode === 'edit' && onSaveRelated && Object.keys(relatedEdits).length > 0) {
        await onSaveRelated(relatedEdits);
      }
      onClose();
      // "Thêm & mở lại": mở lại form trống rồi bật luôn máy quét QR
      if (reopen && ok === true && onSaveAndNew) {
        autoScanTriggeredRef.current = true; // chặn effect autoScan mở trùng
        onSaveAndNew({ ngay_nhan: ngayNhan });
        setTimeout(() => {
          if (onOpenQrScan) {
            onOpenQrScan((code) => {
              handleMvdChange(code);
            });
          }
        }, 150);
      }
    } catch (err) {
      toast.error('Lỗi khi lưu: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Overlay Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Drawer Container */}
      <div
        ref={drawerRef}
        className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-md bg-white shadow-2xl flex flex-col transition-all duration-300 animate-in slide-in-from-right"
      >
        {/* Drawer Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {mode === 'create'
                ? 'Thêm sản phẩm hàng hoàn'
                : mode === 'copy'
                ? 'Sao chép hàng hoàn'
                : 'Chi tiết hàng hoàn'}
            </h3>
            <p className="text-[10px] text-slate-500 mt-0.5 uppercase font-medium">
              Row ID: {initialData?.id || (mode === 'create' ? `NEW-${Date.now()}` : '-')}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {mode === 'edit' && relatedMvdItems.length > 0 && (
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700" title="Hiển thị sản phẩm khác cùng MVD">
                <input type="checkbox" checked={showRelatedMvd} onChange={(e) => setShowRelatedMvd(e.target.checked)} className="accent-indigo-600" />
                <span>SP cùng MVD</span>
              </label>
            )}
            {mode === 'edit' && !isKinhDoanh && (
              <button
                type="button"
                onClick={() => onCopy(initialData)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 rounded-lg text-xs font-semibold transition-all"
                title="Sao chép đơn này"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Drawer Body Form */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scrollbar">
          <div className="grid grid-cols-2 gap-2.5">
            {/* MVD */}
            <div className="col-span-2">
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <input
                    type="text"
                    required
                    value={mvd}
                    onChange={(e) => handleMvdChange(e.target.value)}
                    placeholder="Mã vận đơn chính (MVD)... *"
                    className="w-full pl-3 pr-8 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  {mvd && (
                    <button
                      type="button"
                      onClick={() => {
                        setMvd('');
                        setMvdSuggestions([]);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenQrScan((code) => handleMvdChange(code))}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-slate-50 hover:bg-slate-100 font-bold flex items-center gap-1 shrink-0"
                >
                  <Camera className="w-4 h-4 text-indigo-600" />
                  <span>QR</span>
                </button>
              </div>
              {/* Gợi ý nằm trong form (không đè lên), đẩy các ô bên dưới xuống */}
              {mvdSuggestions.length > 0 && (
                <div className="mt-1.5 bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-slate-50 border-b border-slate-200 px-3 py-1 flex items-center justify-between text-[11px] font-bold text-slate-500">
                    <span>Gợi ý MVD ({mvdSuggestions.length})</span>
                    <button
                      type="button"
                      onClick={() => setMvdSuggestions([])}
                      className="text-slate-400 hover:text-rose-600 hover:bg-slate-200 px-1.5 py-0.5 rounded text-xs font-bold transition-colors"
                      title="Đóng gợi ý"
                    >
                      ✕ Đóng
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto">
                    {mvdSuggestions.map((item, i) => renderSuggestionItem(item, 'mvd', i))}
                  </div>
                </div>
              )}
            </div>

                          {/* Duplicate MVD Notice */}
            {duplicateMvdNotice && (
              <div className="col-span-2">
                <div className="bg-amber-50 text-amber-700 px-3 py-2 rounded-lg border border-amber-200 text-xs font-bold">
                  <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                  <span>{duplicateMvdNotice}</span>
                  </div>
                  <div className="mt-1 space-y-1">
                    {duplicateMvdItems.map((item, index) => (
                      <div key={item.rowIndex || index} className="flex items-center justify-between gap-2 rounded border border-amber-200 bg-white/70 px-2 py-1 text-[10px]">
                        <span className="min-w-0 flex-1 truncate">
                          {item.ngay_nhan || '-'} · {item.ma_gian || '-'} · {item.sku_ct || item.sku || '-'} · SLG {item.slg || '1'} · {item.trang_thai || '-'}
                        </span>
                        {onOpenExisting && (
                          <button type="button" onClick={() => onOpenExisting(item)} className="shrink-0 rounded-md bg-amber-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-amber-700">
                            Mở chỉnh sửa {index + 1}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

                        {/* Mã gian */}
            <div ref={maGianRef} className="col-span-2 relative z-40">
              <input
                type="text"
                value={maGian}
                onChange={(e) => handleMaGianInput(e.target.value)}
                onBlur={handleMaGianBlur}
                onFocus={(e) => handleMaGianInput(e.target.value)}
                placeholder="Mã gian (gõ > 3 ký tự để tìm SKU CT)..."
                title="Mã gian (3 ký tự). Nếu gõ > 3 ký tự (VD: z068) sẽ hiện gợi ý SKU CT"
                className="w-full pl-3 pr-8 py-2 border border-slate-300 rounded-lg text-xs font-medium outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              {(maGian || maGianSuggestions.length > 0 || maGianSkuCtSuggestions.length > 0) && (
                <button
                  type="button"
                  onClick={() => { handleMaGianInput(''); setMaGianSuggestions([]); setMaGianSkuCtSuggestions([]); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 hover:bg-slate-100 p-1 rounded-md text-xs font-bold transition-colors"
                  title={maGian ? "Xóa" : "Đóng gợi ý"}
                >
                  ✕
                </button>
              )}
              {(maGianSuggestions.length > 0 || maGianSkuCtSuggestions.length > 0) && (
                <div 
                  className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-64 overflow-y-auto"
                  onMouseDown={(e) => e.preventDefault()}
                >
                  {/* Trường hợp gõ > 3 ký tự: Hiện gợi ý SKU CT */}
                  {maGianSkuCtSuggestions.length > 0 && (
                    <>
                      <div className="sticky top-0 bg-indigo-50 border-b border-indigo-200 px-3 py-1.5 flex items-center justify-between text-[11px] font-bold text-indigo-700 z-10">
                        <span className="flex items-center gap-1.5 flex-wrap">
                          <span>Gợi ý SKU CT ({maGianSkuCtSuggestions.length}) ➔ Bấm để điền vào SKU CT</span>
                          {skuCtFirstChar && (
                            <span className="px-1.5 py-0.5 bg-indigo-600 text-white rounded text-[10px]">
                              Ký tự đầu: {skuCtFirstChar}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMaGianSkuCtSuggestions([]);
                          }}
                          className="text-slate-400 hover:text-rose-600 hover:bg-slate-200 px-1.5 py-0.5 rounded text-xs font-bold transition-colors flex items-center gap-1"
                          title="Đóng gợi ý"
                        >
                          <span>✕</span> Đóng
                        </button>
                      </div>
                      {maGianSkuCtSuggestions.map((item, i) => (
                        <div
                          key={i}
                          onClick={() => selectSkuCtFromMaGian(item)}
                          className="p-2.5 hover:bg-indigo-50 cursor-pointer border-b border-slate-100 last:border-0 text-xs transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-indigo-700">{item.sku_ct || item.id_sp_ct}</span>
                            {item.sku && (
                              <span className="text-[10px] bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded font-medium border border-indigo-200">
                                Mã: {item.sku}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-600 truncate mt-0.5" title={item.ten_sp}>
                            {item.ten_sp || 'Chưa có tên SP'}
                          </div>
                        </div>
                      ))}
                    </>
                  )}

                  {/* Trường hợp gõ <= 3 ký tự: Hiện gợi ý Mã gian */}
                  {maGianSuggestions.length > 0 && (
                    <>
                      <div className="sticky top-0 bg-slate-50 border-b border-slate-200 px-3 py-1 flex items-center justify-between text-[11px] font-bold text-slate-500 z-10">
                        <span>Gợi ý mã gian ({maGianSuggestions.length})</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMaGianSuggestions([]);
                          }}
                          className="text-slate-400 hover:text-rose-600 hover:bg-slate-200 px-1.5 py-0.5 rounded text-xs font-bold transition-colors flex items-center gap-1"
                          title="Đóng gợi ý"
                        >
                          <span>✕</span> Đóng
                        </button>
                      </div>
                      {maGianSuggestions.map((item, i) => (
                        <div
                          key={i}
                          onClick={() => {
                            setMaGian(item);
                            setMaGianSuggestions([]);
                            setMaGianSkuCtSuggestions([]);
                            skuCtInputRef.current?.focus();
                          }}
                          className="p-2 hover:bg-blue-50 cursor-pointer border-b border-slate-100 last:border-0 text-xs font-medium text-slate-700"
                        >
                          {item}
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* SKU CT with Auto-suggestions + First-Char Layer 2 Filter */}
            <div ref={skuCtRowRef} className="col-span-2 relative z-30">
              <div className="flex gap-2">
                {/* Ô nhập SKU chi tiết (Lớp 1) */}
                <div className="relative flex-1">
                  <input
                    ref={skuCtInputRef}
                    type="text"
                    value={skuCt}
                    onChange={(e) => handleSkuCtInput(e.target.value)}
                    onFocus={() => {
                      if (skuCt || skuCtFirstChar) {
                        const q = (skuCt || '').trim();
                        if (skuCtFirstChar || q.length < 8 || !q.includes('-')) {
                          setSkuCtSuggestions(searchSkuCtMatches(q, skuCtFirstChar));
                        }
                      }
                    }}
                    placeholder="SKU chi tiết (10 ký tự)..."
                    title="SKU Chi tiết (10 ký tự - VD: Z068-WH-00, 201B-NA-00...)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold text-indigo-700 outline-none focus:ring-2 focus:ring-blue-500/20 pr-8"
                  />
                  {(skuCt || skuCtSuggestions.length > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSkuCtInput('');
                        setSkuCtSuggestions(skuCtFirstChar ? searchSkuCtMatches('', skuCtFirstChar) : []);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 hover:bg-slate-100 p-1 rounded-md text-xs font-bold transition-colors"
                      title="Xóa / Đóng gợi ý"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Ô điền ký tự đầu tiên để lọc lớp 2 */}
                <div className="relative w-28 sm:w-32 shrink-0">
                  <input
                    type="text"
                    value={skuCtFirstChar}
                    onChange={(e) => handleSkuCtFirstCharInput(e.target.value)}
                    onFocus={() => {
                      if (skuCtFirstChar || skuCt) {
                        const rawCt = (skuCt || '').trim();
                        let matches = searchSkuCtMatches(rawCt, skuCtFirstChar);
                        if (matches.length === 0 && skuCtFirstChar && rawCt.length >= 8 && rawCt.includes('-')) {
                          matches = searchSkuCtMatches('', skuCtFirstChar);
                        }
                        setSkuCtSuggestions(matches);
                      }
                    }}
                    placeholder="Ký tự đầu..."
                    title="Điền ký tự đầu tiên để lọc lớp 2 cho SKU CT (VD: Z, S, H, 2...)"
                    className="w-full px-2.5 py-2 border border-indigo-300 bg-indigo-50/40 rounded-lg text-xs font-bold text-indigo-700 uppercase placeholder:normal-case placeholder:font-normal placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 pr-6 text-center"
                  />
                  {skuCtFirstChar && (
                    <button
                      type="button"
                      onClick={() => handleSkuCtFirstCharInput('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 hover:bg-indigo-100 p-0.5 rounded text-xs font-bold transition-colors"
                      title="Xóa lọc ký tự đầu"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              {skuCtSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-64 overflow-y-auto">
                  {skuCtSuggestions.length > 0 && (
                    <>
                      <div className="sticky top-0 bg-slate-50 border-b border-slate-200 px-3 py-1.5 flex items-center justify-between text-[11px] font-bold text-slate-500 z-10">
                        <span className="flex items-center gap-1.5 flex-wrap">
                          <span>Gợi ý SKU CT ({skuCtSuggestions.length})</span>
                          {skuCtFirstChar && (
                            <span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-700 rounded text-[10px]">
                              Ký tự đầu: {skuCtFirstChar}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSkuCtSuggestions([]);
                          }}
                          className="text-slate-400 hover:text-rose-600 hover:bg-slate-200 px-1.5 py-0.5 rounded text-xs font-bold transition-colors flex items-center gap-1"
                          title="Đóng gợi ý"
                        >
                          <span>✕</span> Đóng
                        </button>
                      </div>
                      {skuCtSuggestions.map((item, i) => (
                        <div
                          key={i}
                          onClick={() => selectSkuCt(item)}
                          className="p-2.5 hover:bg-blue-50 cursor-pointer border-b border-slate-100 last:border-0 text-xs transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-indigo-700">{item.sku_ct || item.id_sp_ct}</span>
                            {item.sku && (
                              <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-medium border border-slate-200">
                                Mã: {item.sku}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-600 truncate mt-0.5" title={item.ten_sp}>
                            {item.ten_sp || 'Chưa có tên SP'}
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>

            {mode === 'edit' ? (
              <>
                {/* SKU */}
                <div>
                  <input type="text" value={sku} onChange={(e) => setSku(e.target.value)} placeholder="Mã SKU..." className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-700 bg-slate-50 outline-none focus:ring-2 focus:ring-blue-500/20" />
                </div>

                {/* SLG with Steppers */}
                <div>
                  <div className="flex items-center h-8">
                    <span className="px-2 text-[10px] font-bold text-slate-500 bg-slate-100 border border-r-0 border-slate-300 rounded-l-lg h-full flex items-center uppercase">SLG</span>
                    <button type="button" onClick={() => setSlg((prev) => Math.max(1, prev - 1))} className="w-7 h-full flex items-center justify-center border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">-</button>
                    <input type="number" min="1" value={slg} onChange={(e) => setSlg(Math.max(1, parseInt(e.target.value) || 1))} className="flex-1 w-full h-full text-center border-y border-slate-300 text-xs font-bold text-slate-900 outline-none" />
                    <button type="button" onClick={() => setSlg((prev) => prev + 1)} className="w-7 h-full flex items-center justify-center border border-slate-300 rounded-r-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">+</button>
                  </div>
                </div>
              </>
            ) : (
              <div className="col-span-2 grid grid-cols-4 gap-1">
                <div className="col-span-3 min-w-0">
                  <input type="text" value={tinhTrang} onChange={(e) => setTinhTrang(e.target.value)} placeholder="Tình trạng (vd: nguyên seal, vỡ vỏ, móp méo...)" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500/20" />
                </div>
                <div className="col-span-1 min-w-0">
                  <div className="flex items-center h-8">
                    {mode === 'edit' && <span className="px-2 text-[10px] font-bold text-slate-500 bg-slate-100 border border-r-0 border-slate-300 rounded-l-lg h-full flex items-center uppercase">SLG</span>}
                    <button type="button" onClick={() => setSlg((prev) => Math.max(1, prev - 1))} className="w-7 h-full flex items-center justify-center border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">-</button>
                    <input type="number" min="1" value={slg} onChange={(e) => setSlg(Math.max(1, parseInt(e.target.value) || 1))} className="flex-1 w-full h-full text-center border-y border-slate-300 text-xs font-bold text-slate-900 outline-none" />
                    <button type="button" onClick={() => setSlg((prev) => prev + 1)} className="w-7 h-full flex items-center justify-center border border-slate-300 rounded-r-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">+</button>
                  </div>
                </div>
                <div className="col-span-4">
                  <TinhTrangGoiY value={tinhTrang} onChange={setTinhTrang} />
                </div>
              </div>
            )}

            {/* Hoàn / Trả và Kho của sản phẩm chính */}
            <div>
              <div className="flex items-center h-8 p-0.5 border border-slate-300 rounded-lg bg-slate-100 gap-1">
                {['Hoàn', 'Trả'].map((ht) => (
                  <button key={ht} type="button" onClick={() => setHoanTra(ht)} className={`flex-1 h-full rounded text-[11px] font-bold ${hoanTra === ht ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}>{ht}</button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center h-8 p-0.5 border border-slate-300 rounded-lg bg-slate-100 gap-1">
                {['KHO', 'BH'].map((k) => (
                  <button key={k} type="button" onClick={() => setKho(k)} className={`flex-1 h-full rounded text-[11px] font-bold ${kho === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}>{k}</button>
                ))}
              </div>
            </div>

            {/* Tình trạng khi chỉnh sửa */}
            {mode === 'edit' && <div className="col-span-2">
              <input
                type="text"
                value={tinhTrang}
                onChange={(e) => setTinhTrang(e.target.value)}
                placeholder="Tình trạng (vd: nguyên seal, vỡ vỏ, móp méo...)"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <TinhTrangGoiY value={tinhTrang} onChange={setTinhTrang} />
            </div>}

            {/* Tên SP */}
            <div className="col-span-2">
              <input
                type="text"
                value={tenSp}
                readOnly
                placeholder="Tên sản phẩm (tự động theo SKU CT)..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-500 bg-slate-50 outline-none cursor-not-allowed"
              />
            </div>
            {mode === 'edit' && relatedMvdItems.length > 0 && showRelatedMvd && (
              <div className="col-span-2 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-2">
                <div className="mb-1 text-[11px] font-bold text-indigo-700">
                  Sản phẩm khác cùng MVD ({relatedMvdItems.length})
                </div>
                <div className="space-y-1">
                  {relatedMvdItems.map((item) => {
                    const edit = relatedEdits[item.rowIndex] || item;
                    const update = (field, value) => setRelatedEdits((prev) => {
                      const next = { ...prev, [item.rowIndex]: { ...prev[item.rowIndex], [field]: value } };
                      if (field === 'sku_ct') {
                        const sp = sanphamData.find((s) => (s.sku_ct || s.sku_con || s.id_sp_ct || '').trim().toLowerCase() === value.trim().toLowerCase());
                        if (sp) {
                          next[item.rowIndex].sku = sp.sku || sp.id_sp || next[item.rowIndex].sku;
                          next[item.rowIndex].ten_sp = sp.ten_sp || sp.ten || next[item.rowIndex].ten_sp;
                        }
                      }
                      return next;
                    });
                    const relatedQuery = (edit.sku_ct || '').trim().toLowerCase();
                    const skuSuggestions = relatedQuery ? [
                      ...sanphamData.map((s) => ({ sku_ct: s.sku_ct || s.sku_con || s.id_sp_ct, sku: s.sku || s.id_sp, ten_sp: s.ten_sp || s.ten })) ,
                      ...udctData.map((u) => ({ sku_ct: u.sku_ct || u.id_sp_ct, sku: u.sku || u.id_sp, ten_sp: u.ten_sp }))
                    ].filter((s, index, list) => s.sku_ct && (s.sku_ct.toLowerCase().includes(relatedQuery) || (s.sku || '').toLowerCase().includes(relatedQuery)) && list.findIndex((x) => (x.sku_ct || '').toLowerCase() === s.sku_ct.toLowerCase()) === index).slice(0, 8) : [];
                    return (
                      <div key={item.rowIndex} className="space-y-1 rounded-md border border-indigo-100 bg-white p-2 text-xs">
                        <div className="grid grid-cols-[1fr_115px] gap-1">
                          <div className="relative">
                            <input value={edit.sku_ct || ''} onChange={(e) => update('sku_ct', e.target.value)} onFocus={(e) => update('sku_ct', e.target.value)} placeholder="SKU chi tiết..." className="w-full rounded border border-slate-200 px-2 py-1 font-semibold" />
                            {skuSuggestions.length > 0 && (
                              <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-40 overflow-y-auto rounded border border-slate-200 bg-white shadow-lg">
                                {skuSuggestions.map((suggestion) => (
                                  <button key={suggestion.sku_ct} type="button" onClick={() => { update('sku_ct', suggestion.sku_ct); }} className="block w-full border-b border-slate-100 px-2 py-1.5 text-left text-[11px] hover:bg-indigo-50">
                                    <span className="font-bold text-indigo-700">{suggestion.sku_ct}</span>
                                    <span className="ml-2 text-slate-500">{suggestion.sku || ''}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <input placeholder="Ký tự đầu..." className="w-full rounded border border-slate-200 px-2 py-1 text-slate-500" />
                        </div>
                        <div className="grid grid-cols-[1fr_80px] gap-1">
                          <input value={edit.sku || ''} onChange={(e) => update('sku', e.target.value)} placeholder="Mã SKU..." className="w-full rounded border border-slate-200 px-2 py-1" />
                          <div className="flex h-7 items-center">
                            <button type="button" onClick={() => update('slg', Math.max(1, (parseInt(edit.slg, 10) || 1) - 1))} className="h-full w-6 rounded-l border border-slate-200 bg-slate-100 font-bold">-</button>
                            <input type="number" min="1" value={edit.slg || '1'} onChange={(e) => update('slg', Math.max(1, parseInt(e.target.value) || 1))} className="h-full w-full border-y border-slate-200 px-1 text-center font-bold" />
                            <button type="button" onClick={() => update('slg', (parseInt(edit.slg, 10) || 1) + 1)} className="h-full w-6 rounded-r border border-slate-200 bg-slate-100 font-bold">+</button>
                          </div>
                        </div>
                        <input value={edit.tinh_trang || ''} onChange={(e) => update('tinh_trang', e.target.value)} placeholder="Tình trạng..." className="w-full rounded border border-slate-200 px-2 py-1" />
                        <input value={edit.ten_sp || ''} onChange={(e) => update('ten_sp', e.target.value)} placeholder="Tên sản phẩm..." className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1" />
                        <div className="grid grid-cols-2 gap-1">
                          <div className="flex h-7 items-center rounded border border-slate-200 bg-slate-100 p-0.5">
                            {['Hoàn', 'Trả'].map((value) => (
                              <button key={value} type="button" onClick={() => update('trang_thai', value)} className={`flex-1 rounded text-[10px] font-bold ${edit.trang_thai === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{value}</button>
                            ))}
                          </div>
                          <div className="flex h-7 items-center rounded border border-slate-200 bg-slate-100 p-0.5">
                            {['KHO', 'BH'].map((value) => (
                              <button key={value} type="button" onClick={() => update('kho', value)} className={`flex-1 rounded text-[10px] font-bold ${edit.kho === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{value}</button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

{/* MVD 2 */}
              <div className="col-span-2 relative">
                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={mvd2}
                      onChange={(e) => handleMvd2Input(e.target.value)}
                      onFocus={(e) => handleMvd2Input(e.target.value)}
                      placeholder="MVD 2 (Mã phụ)..."
                      className="w-full pl-3 pr-8 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    {mvd2 && (
                      <button
                        type="button"
                        onClick={() => { setMvd2(''); setMvd2Suggestions([]); }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                        title="Xóa MVD 2"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!mvd2?.trim()}
                    onClick={handleCopyMvd2}
                    title="Sao chép MVD 2"
                    className={`px-2.5 py-2 border rounded-lg text-xs font-bold flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      copiedMvd2
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                        : 'bg-slate-50 border-slate-300 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 text-slate-700'
                    }`}
                  >
                    {copiedMvd2 ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4 text-blue-600" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenQrScan((code) => { setMvd2(code); setMvd2Suggestions([]); })}
                    className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-slate-50 hover:bg-slate-100 font-bold flex items-center gap-1 shrink-0"
                  >
                    <Camera className="w-4 h-4 text-indigo-600" />
                    <span>QR</span>
                  </button>
                </div>
                
                {mvd2Suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-48 overflow-y-auto">
                    {mvd2Suggestions.map((item, i) => renderSuggestionItem(item, 'mvd2', i))}
                  </div>
                )}
              </div>

              
{/* MDH */}
            <div className="col-span-2 relative">
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={mdh}
                    onChange={(e) => handleMdhInput(e.target.value)}
                    onFocus={(e) => handleMdhInput(e.target.value)}
                    placeholder="Mã đơn hàng / Order ID..."
                    className="w-full pl-3 pr-8 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500/20 uppercase"
                  />
                  {mdh && (
                    <button
                      type="button"
                      onClick={() => { handleMdhInput(''); setMdhSuggestions([]); }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
              
              {mdhSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 bottom-full mb-1 bg-white border border-slate-200 rounded-xl shadow-[0_-10px_20px_-10px_rgba(0,0,0,0.15)] z-[100] max-h-56 overflow-y-auto">
                  {mdhSuggestions.map((item, i) => renderSuggestionItem(item, 'mdh', i))}
                </div>
              )}
            </div>

            
{/* Ngày nhận with Steppers */}
            <div className="col-span-2">
              <div className="flex items-center h-8">
                <span className="px-2 text-[10px] font-bold text-slate-500 bg-slate-100 border border-r-0 border-slate-300 rounded-l-lg h-full flex items-center uppercase whitespace-nowrap">Ngày nhận</span>
                <button
                  type="button"
                  onClick={() => setNgayNhan((prev) => shiftDate(prev, -1))}
                  className="w-8 h-full flex items-center justify-center border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  -
                </button>
                <input
                  type="date"
                  value={ngayNhan}
                  onChange={(e) => setNgayNhan(e.target.value)}
                  className="flex-1 w-full h-full text-center border-y border-slate-300 text-[11px] font-semibold text-slate-800 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setNgayNhan((prev) => shiftDate(prev, 1))}
                  className="w-8 h-full flex items-center justify-center border border-slate-300 rounded-r-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  +
                </button>
              </div>
            </div>


            
            {/* Đối chiếu với module Check ngày */}
            {checkNgayResult && (
              <div className="col-span-2">
                {checkNgayResult.loading ? (
                  <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang kiểm tra Check ngày...
                  </div>
                ) : checkNgayResult.matches.length > 0 ? (
                  <div className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-[11px] text-emerald-800">
                    <div className="flex items-center gap-1.5 font-bold">
                      <CalendarCheck className="w-3.5 h-3.5" /> Check ngày: Có
                    </div>
                    {checkNgayResult.matches.slice(0, 3).map((m, i) => (
                      <div key={i} className="mt-0.5 truncate">
                        {m.ngay || '-'} · {m.ten_gian || '-'}
                        {m.ma_gian ? ` (${m.ma_gian})` : ''}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-[11px] font-bold text-rose-600">
                    <CalendarCheck className="w-3.5 h-3.5" /> Check ngày: Chưa thấy
                  </div>
                )}
              </div>
            )}

            {/* 3 Real Photos Upload */}
            <div className="col-span-2 space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <div className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Ảnh thực tế (Tối đa 3 ảnh)</span>
                </div>
                <span className="text-[10px] text-slate-400">Chụp camera hoặc chọn từ tệp</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[
                  { slot: 1, val: anh1, setter: setAnh1 },
                  { slot: 2, val: anh2, setter: setAnh2 },
                  { slot: 3, val: anh3, setter: setAnh3 },
                ].map(({ slot, val, setter }) => (
                  <div key={slot} className="relative aspect-4/5 sm:aspect-square flex flex-col">
                    {val ? (
                      <div className="relative w-full h-full group rounded-xl overflow-hidden border border-slate-300/80 shadow-2xs bg-slate-900">
                        <img
                          src={val}
                          alt={`Ảnh ${slot}`}
                          onClick={() => onOpenImagePreview && onOpenImagePreview(val)}
                          className="w-full h-full object-cover cursor-pointer hover:opacity-90 transition-opacity"
                          title="Bấm để xem ảnh phóng to"
                        />
                        {uploadingSlots[slot] && (
                          <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center text-white text-[10px] font-bold gap-1 z-10 backdrop-blur-2xs">
                            <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                            <span>Đang tải...</span>
                          </div>
                        )}

                        {/* Badge Tên Ảnh */}
                        <div className="absolute top-1 left-1 bg-black/60 text-white text-[9px] font-bold px-1.5 py-0.5 rounded backdrop-blur-xs pointer-events-none">
                          Ảnh {slot}
                        </div>

                        {/* Nút Xóa ảnh */}
                        <button
                          type="button"
                          onClick={() => setter('')}
                          className="absolute top-1 right-1 bg-rose-600 hover:bg-rose-700 text-white p-1 rounded-full shadow-md transition-colors z-10 cursor-pointer"
                          title="Xóa ảnh này"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>

                        {/* Thanh tác vụ chụp lại / đổi file dưới ảnh */}
                        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent p-1 flex items-center justify-center gap-1 z-10 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => handleTriggerCamera(slot)}
                            className="px-1.5 py-0.5 rounded bg-white/20 hover:bg-white/40 text-white text-[9px] font-bold flex items-center gap-0.5 backdrop-blur-xs cursor-pointer"
                            title="Tự chụp lại ảnh mới"
                          >
                            <Camera className="w-3 h-3" />
                            <span>Chụp lại</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTriggerFile(slot)}
                            className="px-1.5 py-0.5 rounded bg-white/20 hover:bg-white/40 text-white text-[9px] font-bold flex items-center gap-0.5 backdrop-blur-xs cursor-pointer"
                            title="Chọn file khác"
                          >
                            <FolderOpen className="w-3 h-3" />
                            <span>Đổi file</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="w-full h-full flex flex-col justify-between border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-xl bg-slate-50/80 hover:bg-indigo-50/20 p-2 transition-all shadow-2xs">
                        {uploadingSlots[slot] ? (
                          <div className="flex-1 flex flex-col items-center justify-center gap-1.5 py-4">
                            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                            <span className="text-[9px] font-bold text-indigo-600">Đang tải...</span>
                          </div>
                        ) : (
                          <>
                            {/* Tiêu đề slot */}
                            <div className="flex items-center justify-between pb-1">
                              <span className="text-[10px] font-bold text-slate-700 flex items-center gap-1">
                                <ImageIcon className="w-3 h-3 text-slate-400" />
                                Ảnh {slot}
                              </span>
                              <span className="text-[8.5px] font-medium text-slate-400 bg-slate-200/60 px-1 py-0.2 rounded">Trống</span>
                            </div>

                            {/* 2 Nút bấm riêng biệt: Chụp ảnh & Chọn file */}
                            <div className="flex flex-col gap-1 mt-auto">
                              <button
                                type="button"
                                onClick={() => handleTriggerCamera(slot)}
                                className="w-full py-1.5 px-1 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 shadow-2xs transition-all cursor-pointer"
                                title="Chụp ảnh trực tiếp từ camera"
                              >
                                <Camera className="w-3.5 h-3.5 shrink-0" />
                                <span>Chụp ảnh</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleTriggerFile(slot)}
                                className="w-full py-1.5 px-1 bg-white hover:bg-slate-100 active:scale-95 text-slate-700 border border-slate-200 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 shadow-2xs transition-all cursor-pointer"
                                title="Chọn ảnh có sẵn từ tệp / thư viện máy"
                              >
                                <FolderOpen className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span>Chọn file</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Hidden Inputs cho 3 slots (1 input cho camera native, 1 input cho file thư viện) */}
              {[1, 2, 3].map((slot) => (
                <React.Fragment key={slot}>
                  <input
                    ref={cameraInputRefs[slot]}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => handleImageUpload(e, slot)}
                    className="hidden"
                  />
                  <input
                    ref={fileInputRefs[slot]}
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageUpload(e, slot)}
                    className="hidden"
                  />
                </React.Fragment>
              ))}
            </div>

            {/* History text */}
            {historyText && (
              <div className="col-span-2 mt-2 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                  <History className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Lịch sử chỉnh sửa</span>
                </div>
                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200 text-[11px] text-slate-600 max-h-28 overflow-y-auto whitespace-pre-line font-mono">
                  {historyText}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Drawer Sticky Bottom Footer */}
        <div className="p-2.5 sm:p-3 border-t border-slate-200 flex items-center gap-2 bg-white shrink-0 sticky bottom-0 z-20 shadow-[0_-4px_10px_rgba(0,0,0,0.05)]">
          {mode === 'edit' && !isKinhDoanh && (
            <button
              type="button"
              onClick={() => onDelete(initialData)}
              className="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-600 font-bold rounded-lg hover:bg-rose-100 active:bg-rose-200 transition-all text-sm shrink-0"
            >
              Xóa
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-200 text-slate-600 font-bold rounded-lg hover:bg-slate-50 transition-all text-sm shrink-0"
          >
            Hủy
          </button>

          {(mode === 'create' || mode === 'copy') && onSaveAndNew && (
            <button
              type="button"
              onClick={(e) => handleSubmit(e, { reopen: true })}
              disabled={saving}
              title="Lưu rồi mở lại form mới và bật quét QR"
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-bold rounded-lg text-sm transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-1.5 disabled:opacity-60 shrink-0"
            >
              <span>Thêm &amp; mở lại</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="flex-1 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-bold py-2 px-3 rounded-lg text-sm transition-all shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang lưu...</span>
              </>
            ) : (
              <span>{mode === 'create' || mode === 'copy' ? 'Thêm mới' : 'Lưu thay đổi'}</span>
            )}
          </button>
        </div>
      </div>

      {/* Modal chụp ảnh từ Webcam máy tính */}
      <CameraCaptureModal
        isOpen={cameraModalSlot !== null}
        onClose={() => setCameraModalSlot(null)}
        onCapture={(file) => {
          if (cameraModalSlot) {
            handleImageUpload(file, cameraModalSlot);
          }
        }}
        title={`Chụp ảnh thực tế - Ảnh ${cameraModalSlot || ''}`}
      />
    </>
  );
}

