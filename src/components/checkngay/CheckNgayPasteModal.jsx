import React, { useEffect, useMemo, useState } from 'react';
import { X, Loader2, ClipboardPaste } from 'lucide-react';
import DateRangePicker from '../common/DateRangePicker';
import { useToast } from '../../context/ToastContext';
import { CONFIG } from '../../config/config';
import { appendSheetData } from '../../services/googleSheetsApi';
import { formatYmdToDmy } from '../../utils/dateUtils';

const norm = (v) => (v ?? '').toString().trim().toUpperCase();
// Chỉ coi là mã thật (để báo trùng) khi toàn chữ/số, bỏ qua "Ảnh mờ"...
const isCode = (v) => /^[A-Z0-9-]{6,}$/.test(norm(v));
const gianFromTen = (ten) => {
  const m = (ten || '').match(/\(([A-Za-z0-9]{2,6})\)\s*$/);
  return m ? m[1].toUpperCase() : '';
};

/**
 * Dán nhiều dòng (copy từ Excel / Google Sheet) để thêm hàng loạt vào CHECK_NGAY.
 * Mỗi dòng: [STT] | MVD trả | MDH trả | Tên gian | [Mã gian] — cách nhau bằng Tab.
 */
export default function CheckNgayPasteModal({ open, onClose, rows, defaultDate, onSaved }) {
  const { showToast } = useToast();
  const [text, setText] = useState('');
  const [ngay, setNgay] = useState(defaultDate);
  const [skipDup, setSkipDup] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setText('');
      setNgay(defaultDate);
    }
  }, [open, defaultDate]);

  const existing = useMemo(() => {
    const m = new Map();
    rows.forEach((r) => {
      if (isCode(r.mvd) && !m.has(norm(r.mvd))) m.set(norm(r.mvd), r);
    });
    return m;
  }, [rows]);

  const parsed = useMemo(() => {
    const seen = new Set();
    return text
      .split(/\r?\n/)
      // Copy từ Excel/Sheet thì cách nhau bằng Tab; không có Tab thì tách theo 2 dấu cách trở lên
      .map((line) => (line.includes('\t') ? line.split('\t') : line.trim().split(/\s{2,}/)).map((c) => c.trim()))
      .filter((cells) => cells.some(Boolean))
      .map((cells) => {
        // Cột đầu là số thứ tự (1, 2, 3...) thì bỏ
        if (cells.length >= 3 && /^\d{1,4}$/.test(cells[0])) cells = cells.slice(1);
        const [mvd = '', mdh = '', ten_gian = '', maGianCell = ''] = cells;
        const ma_gian = maGianCell.toUpperCase() || gianFromTen(ten_gian);
        const k = norm(mvd);
        let dup = '';
        if (isCode(mvd)) {
          const old = existing.get(k);
          if (old) dup = `Đã có ID ${old.id || '?'}`;
          else if (seen.has(k)) dup = 'Trùng trong danh sách dán';
          seen.add(k);
        }
        return { mvd, mdh, ten_gian, ma_gian, dup };
      })
      .filter((r) => r.mvd || r.mdh);
  }, [text, existing]);

  const toAdd = skipDup ? parsed.filter((r) => !r.dup) : parsed;
  const dupCount = parsed.filter((r) => r.dup).length;

  if (!open) return null;

  const handleSave = async () => {
    if (toAdd.length === 0) {
      showToast('Không có dòng nào để thêm', 'warning');
      return;
    }
    const nextId = rows.reduce((max, r) => Math.max(max, parseInt(r.id, 10) || 0), 0) + 1;
    const lastRaw = [...rows].reverse().find((r) => r.ngayRaw)?.ngayRaw || '';
    const ngayOut = lastRaw.includes('/') ? formatYmdToDmy(ngay) : ngay;
    const values = toAdd.map((r, i) => [String(nextId + i), ngayOut, r.mvd, r.mdh, r.ten_gian, r.ma_gian]);
    setSaving(true);
    try {
      const ok = await appendSheetData(`${CONFIG.checkNgaySheetName}!A:A`, values);
      if (!ok) throw new Error('Không ghi được vào Google Sheet');
      showToast(`Đã thêm ${values.length} dòng (ID ${nextId} - ${nextId + values.length - 1})`, 'success');
      onSaved?.(ngay);
      onClose();
    } catch (err) {
      showToast('Lỗi thêm hàng loạt: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50" onClick={() => !saving && onClose()} />
      <div className="relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-indigo-600" />
            Dán nhiều dòng vào Check ngày
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3 overflow-y-auto min-h-0 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold text-slate-500">Ngày</span>
            <div className="flex items-center h-9 px-1 bg-slate-50 border border-slate-200 rounded-lg">
              <DateRangePicker single value={ngay} onChange={setNgay} />
            </div>
            <label className="flex items-center gap-1.5 text-slate-600 font-semibold cursor-pointer">
              <input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} />
              Bỏ qua MVD đã có
            </label>
          </div>

          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            placeholder={'Copy từ Excel / Google Sheet rồi dán vào đây (Ctrl+V)\nMỗi dòng: [STT]  MVD trả  MDH trả  Tên gian\nvd: 1   SPXVN06652545474C   26120402AQ2GT54   Best Choice Store (BCE)'}
            className="w-full p-3 border border-slate-300 rounded-lg font-mono text-[11px] outline-none focus:ring-2 focus:ring-indigo-200 resize-y"
          />

          {parsed.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-auto max-h-[40vh]">
              <table className="w-full border-collapse">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase sticky top-0">
                  <tr>
                    <th className="px-2 py-1.5 w-8">#</th>
                    <th className="px-2 py-1.5 text-left">MVD trả</th>
                    <th className="px-2 py-1.5 text-left">MDH trả</th>
                    <th className="px-2 py-1.5 text-left">Tên gian</th>
                    <th className="px-2 py-1.5 text-left">Mã gian</th>
                    <th className="px-2 py-1.5 text-left">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parsed.map((r, i) => {
                    const skipped = skipDup && r.dup;
                    return (
                      <tr key={i} className={skipped ? 'text-slate-400 line-through bg-slate-50' : r.dup ? 'bg-amber-50' : ''}>
                        <td className="px-2 py-1 text-center text-slate-400">{i + 1}</td>
                        <td className="px-2 py-1 font-mono font-bold whitespace-nowrap">{r.mvd || '-'}</td>
                        <td className="px-2 py-1 font-mono text-blue-700 whitespace-nowrap">{r.mdh || '-'}</td>
                        <td className="px-2 py-1 whitespace-nowrap">{r.ten_gian || '-'}</td>
                        <td className="px-2 py-1 font-bold">{r.ma_gian || '-'}</td>
                        <td className="px-2 py-1 text-amber-700 font-semibold whitespace-nowrap no-underline">{r.dup}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 px-4 py-3 border-t border-slate-100">
          <span className="text-xs text-slate-500 mr-auto">
            {parsed.length > 0 && (
              <>
                Đọc được <b>{parsed.length}</b> dòng
                {dupCount > 0 && (
                  <>
                    , <b className="text-amber-700">{dupCount}</b> trùng{skipDup ? ' (bỏ qua)' : ''}
                  </>
                )}
              </>
            )}
          </span>
          <button type="button" onClick={onClose} className="px-4 h-9 border border-slate-200 rounded-lg text-sm font-bold text-slate-600 hover:bg-slate-50">
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || toAdd.length === 0}
            className="px-4 h-9 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-bold disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Thêm {toAdd.length} dòng
          </button>
        </div>
      </div>
    </div>
  );
}
