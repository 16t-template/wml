import React, { useEffect, useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import DateRangePicker from '../common/DateRangePicker';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { CONFIG } from '../../config/config';
import { fetchSheetData, batchUpdateSheetValues } from '../../services/googleSheetsApi';
import { formatDateTimeNow } from '../../utils/dateUtils';

const FIELDS = [
  ['ngay', 'Ngày nhận'],
  ['mvd', 'MVD'],
  ['mvd_2', 'MVD 2'],
  ['id_dh', 'MDH'],
  ['ma_gian', 'Mã gian'],
  ['sku_ct', 'SKU CT'],
  ['kho', 'Kho'],
  ['trang_thai', 'Trạng thái'],
  ['tinh_trang', 'Tình trạng'],
];

/**
 * Sửa nhanh 1 dòng Hàng hoàn (sheet HH_BH) từ tab Thống kê của Check ngày.
 * Ghi đúng các cột như màn Hàng hoàn và thêm dòng lịch sử vào cột Ghi chú.
 */
export default function HangHoanQuickEdit({ row, onClose, onSaved }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!row) return;
    setForm({
      ngay: row.ngay || '',
      mvd: row.mvd || '',
      mvd_2: row.mvd_2 || '',
      id_dh: row.id_dh || '',
      ma_gian: row.ma_gian || '',
      sku_ct: row.sku_ct || '',
      kho: row.kho || 'KHO',
      trang_thai: row.trang_thai || 'Hoàn',
      tinh_trang: row.tinh_trang || '',
    });
  }, [row]);

  if (!row || !form) return null;
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.mvd.trim()) {
      showToast('Vui lòng nhập MVD', 'warning');
      return;
    }
    const next = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, (v || '').toString().trim()]));
    next.ma_gian = next.ma_gian.toUpperCase();
    next.sku_ct = next.sku_ct.toUpperCase();

    // Đổi SKU CT thì cập nhật luôn SKU cha và tên sản phẩm theo DS_SP
    let sku = row.sku || '';
    let tenSp = row.ten_sp || '';
    if (next.sku_ct !== (row.sku_ct || '').toUpperCase()) {
      sku = next.sku_ct.includes('-') ? next.sku_ct.split('-')[0] : next.sku_ct.substring(0, 4);
      tenSp = '';
      try {
        const sp = await fetchSheetData(CONFIG.sanphamSheetName);
        const hit = (sp || []).slice(1).find((r) =>
          [r[0], r[1]].some((c) => (c || '').toString().trim().toUpperCase() === next.sku_ct)
        );
        if (hit) {
          const c0 = (hit[0] || '').toString().trim();
          const c1 = (hit[1] || '').toString().trim();
          sku = c0.length <= 5 && c1.length > 5 ? c0 : c1 || sku;
          tenSp = (hit[2] || '').toString().trim();
        }
      } catch {
        // không có DS_SP thì giữ SKU tách từ SKU CT
      }
    }

    const diffs = FIELDS.filter(([k]) => (row[k] || '') !== next[k]).map(
      ([k, label]) => `${label}: "${row[k] || ''}" ➔ "${next[k]}"`
    );
    if (diffs.length === 0) {
      onClose();
      return;
    }
    const nowStr = formatDateTimeNow();
    const editorName = user?.name ? `${user.name} (${user.id})` : user?.id || 'User';
    const log = `[${nowStr} - ${editorName}] Sửa (Check ngày): ${diffs.join(', ')}`;
    const ghiChu = (row.ghi_chu || '').trim() ? `${log}\n${row.ghi_chu.trim()}` : log;

    const sh = CONFIG.hhbhSheetName;
    const ri = row.rowIndex;
    setSaving(true);
    try {
      const ok = await batchUpdateSheetValues([
        { range: `${sh}!B${ri}:E${ri}`, values: [[next.ngay, next.mvd, next.mvd_2, next.ma_gian]] },
        { range: `${sh}!J${ri}:K${ri}`, values: [[sku, next.sku_ct]] },
        { range: `${sh}!M${ri}:P${ri}`, values: [[tenSp, ghiChu, next.tinh_trang, next.trang_thai]] },
        { range: `${sh}!R${ri}:U${ri}`, values: [[editorName, nowStr, next.mvd && next.ma_gian ? `${next.mvd}-${next.ma_gian}` : '', next.kho]] },
        { range: `${sh}!W${ri}`, values: [[next.id_dh]] },
      ]);
      if (!ok) throw new Error('Không ghi được vào Google Sheet');
      showToast('Đã lưu dòng Hàng hoàn', 'success');
      onSaved?.();
      onClose();
    } catch (err) {
      showToast('Lỗi lưu Hàng hoàn: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const input = 'w-full h-9 px-3 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-200';
  const toggle = (k, options) => (
    <div className="flex bg-slate-100 p-0.5 rounded-lg">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => set(k, o)}
          className={`flex-1 h-8 rounded-md text-xs font-bold ${form[k] === o ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'}`}
        >
          {o}
        </button>
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50" onClick={() => !saving && onClose()} />
      <form onSubmit={handleSave} className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h3 className="font-bold text-slate-800 text-sm">Sửa dòng Hàng hoàn</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 grid grid-cols-2 gap-3 text-xs overflow-y-auto">
          <label className="col-span-2">
            <span className="block font-bold text-slate-500 mb-1">MVD</span>
            <input value={form.mvd} onChange={(e) => set('mvd', e.target.value)} className={`${input} font-mono font-bold`} />
          </label>
          <label>
            <span className="block font-bold text-slate-500 mb-1">MVD 2</span>
            <input value={form.mvd_2} onChange={(e) => set('mvd_2', e.target.value)} className={`${input} font-mono`} />
          </label>
          <label>
            <span className="block font-bold text-slate-500 mb-1">MDH</span>
            <input value={form.id_dh} onChange={(e) => set('id_dh', e.target.value)} className={`${input} font-mono`} />
          </label>
          <label>
            <span className="block font-bold text-slate-500 mb-1">Mã gian</span>
            <input value={form.ma_gian} onChange={(e) => set('ma_gian', e.target.value.toUpperCase())} className={`${input} font-bold uppercase`} />
          </label>
          <label>
            <span className="block font-bold text-slate-500 mb-1">SKU CT</span>
            <input value={form.sku_ct} onChange={(e) => set('sku_ct', e.target.value.toUpperCase())} className={`${input} font-mono uppercase`} />
          </label>
          <div>
            <span className="block font-bold text-slate-500 mb-1">Kho</span>
            {toggle('kho', ['KHO', 'BH'])}
          </div>
          <div>
            <span className="block font-bold text-slate-500 mb-1">Trạng thái</span>
            {toggle('trang_thai', ['Hoàn', 'Trả'])}
          </div>
          <label className="col-span-2">
            <span className="block font-bold text-slate-500 mb-1">Tình trạng</span>
            <input value={form.tinh_trang} onChange={(e) => set('tinh_trang', e.target.value)} placeholder="vd: nguyên seal, vỡ vỏ..." className={input} />
          </label>
          <div className="col-span-2">
            <span className="block font-bold text-slate-500 mb-1">Ngày nhận</span>
            <div className="flex items-center h-9 px-1 bg-slate-50 border border-slate-200 rounded-lg">
              <DateRangePicker single value={form.ngay} onChange={(v) => set('ngay', v)} />
            </div>
          </div>
          {row.ten_sp && <p className="col-span-2 text-[11px] text-slate-400 truncate">Sản phẩm: {row.ten_sp}</p>}
        </div>
        <div className="flex items-center gap-2 px-4 py-3 border-t border-slate-100">
          <button type="button" onClick={onClose} className="px-4 h-9 border border-slate-200 rounded-lg text-sm font-bold text-slate-600 hover:bg-slate-50">
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 h-9 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-bold disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Lưu thay đổi
          </button>
        </div>
      </form>
    </div>
  );
}
