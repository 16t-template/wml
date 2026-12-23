import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { getCheckNgayStatus } from '../../utils/checkNgay';
import { Copy, Check } from 'lucide-react';
import { formatYmdToDmy } from '../../utils/dateUtils';
import { formatNumber } from '../../utils/formatters';
import { useColumnWidths } from '../../context/ColumnWidthContext';
import { useToast } from '../../context/ToastContext';
import ResizableTh from '../common/ResizableTh';
import FooterPortal from '../common/FooterPortal';
import Pagination from '../common/Pagination';

export default function HangHoanTable({
  items,
  data,
  skuTongMap,
  checkNgaySet = null,
  selectedIds = [],
  setSelectedIds = () => {},
  onOpenDetail = () => {},
  emptyAction = null,
  onOpenImagePreview = () => {},
}) {
  const list = data || items || [];
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [copiedId, setCopiedId] = useState(null);
  const { getColumnWidth, isColumnVisible, getColStyle } = useColumnWidths();
  const toast = useToast();

  const handleCopyText = async (e, text, rowKey) => {
    e.stopPropagation();
    const val = (text || '').toString().trim().replace(/[\r\n\t]/g, '');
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
      setCopiedId(rowKey);
      toast?.success?.(`Đã sao chép MVD 2: ${val}`, { autoClose: 1500 });
      setTimeout(() => setCopiedId(null), 1500);
    } catch (err) {}
  };

  const colStyle = useCallback(
    (key, defaultW, defAlign) => getColStyle('hang_hoan', key, defaultW, defAlign),
    [getColStyle]
  );

  // Reset page when list length changes
  useEffect(() => {
    setCurrentPage(1);
  }, [list.length]);

  const effectivePageSize = pageSize === 'all' ? Math.max(1, list.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(list.length / effectivePageSize));
  const paginatedList = useMemo(() => {
    if (pageSize === 'all') return list;
    const start = (currentPage - 1) * pageSize;
    return list.slice(start, start + pageSize);
  }, [list, currentPage, pageSize]);

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(list.map(i => i.id || i.rowIndex));
    } else {
      setSelectedIds([]);
    }
  };

  const isAllSelected = list.length > 0 && selectedIds.length === list.length;

  const handleSelectRow = (e, item) => {
    e.stopPropagation();
    const id = item.id || item.rowIndex;
    if (e.target.checked) {
      setSelectedIds(prev => [...prev, id]);
    } else {
      setSelectedIds(prev => prev.filter(i => i !== id));
    }
  };

  if (list.length === 0) {
    return (
      <div className="p-8 text-center text-slate-400 text-sm bg-white rounded-2xl border border-slate-200">
        Không có dữ liệu hàng hoàn phù hợp với bộ lọc.
        {emptyAction}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col flex-1 min-h-[400px]">
      <div className="overflow-x-auto table-container flex-1 max-h-[calc(100vh-235px)] custom-scrollbar">
        <table className="w-full min-w-[980px] border-collapse text-left text-xs">
          <thead className="bg-slate-100 text-slate-700 text-xs font-bold uppercase sticky top-0 z-10 select-none shadow-2xs">
            <tr>
              <th className="px-3 py-2 text-center w-10 min-w-[40px] max-w-[40px] border-r border-slate-200">
                <input 
                  type="checkbox" 
                  checked={isAllSelected}
                  onChange={handleSelectAll}
                  className="w-4 h-4 cursor-pointer accent-blue-600 rounded border-slate-300"
                />
              </th>
              <ResizableTh moduleId="hang_hoan" columnKey="ngay_nhan" defaultWidth={100} align="center">Ngày nhận</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="mvd" defaultWidth={150} align="left">MVD</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="mvd_2" defaultWidth={150} align="left">MVD 2</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="ma_gian" defaultWidth={100} align="center">Mã gian</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="sku" defaultWidth={100} align="center">SKU</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="sku_ct" defaultWidth={140} align="left">SKU CT</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="slg" defaultWidth={70} align="right">SLG</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="ten_sp" defaultWidth={190} align="left">Tên SP</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="kho" defaultWidth={80} align="center">Kho</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="tinh_trang" defaultWidth={100} align="center">Tình trạng</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="trang_thai" defaultWidth={100} align="center">Trạng thái</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="check_ngay" defaultWidth={100} align="center">Check ngày</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="sku_tong" defaultWidth={150} align="left">SKU tổng</ResizableTh>
              <ResizableTh moduleId="hang_hoan" columnKey="anh" defaultWidth={70} align="center">Ảnh</ResizableTh>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white text-xs text-slate-700">
            {paginatedList.map((item, index) => {
              const imgUrl = (item.anh_3 || item.anh_1 || item.anh_2 || '').trim();
              const displayNgay = formatYmdToDmy(item.ngay_nhan) || item.ngay_nhan;
              const isTra =
                (item.trang_thai || '').toLowerCase() === 'trả' ||
                (item.trang_thai || '').toLowerCase() === 'tra';
              const key = `${(item.ngay_nhan || '').toString().trim()}|${(item.mvd || '').toString().trim()}`;
              const bucket = skuTongMap?.get(key);
              const skuTong = bucket?.skuTong || item.sku_tong || '-';
              const maGian = item.ma_gian || '';
              
              const isSelected = selectedIds.includes(item.id || item.rowIndex);
              const isOffline = item.isOffline;

              return (
                <tr
                  key={item.id ? `${item.id}-${index}` : index}
                  onClick={() => onOpenDetail(item, index)}
                  className={`cursor-pointer transition-colors ${
                    isOffline ? 'bg-orange-100 hover:bg-orange-200' :
                    isSelected ? 'bg-blue-50/70 hover:bg-blue-100/70' : 
                    'hover:bg-blue-50/50'
                  }`}
                >
                  <td className="px-3 py-2 text-center border-r border-slate-100" onClick={e => e.stopPropagation()}>
                    <input 
                      type="checkbox" 
                      checked={isSelected}
                      onChange={(e) => handleSelectRow(e, item)}
                      className="w-4 h-4 cursor-pointer accent-blue-600 rounded border-slate-300"
                    />
                  </td>
                  <td
                    className="px-3 py-2 text-center text-slate-700 whitespace-nowrap font-medium overflow-hidden text-ellipsis"
                    style={colStyle('ngay_nhan', 100)}
                  >
                    {displayNgay}
                  </td>
                  <td
                    className="px-3 py-2 text-left font-bold text-slate-900 font-mono select-all whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('mvd', 150)}
                  >
                    {item.mvd}
                  </td>
                  <td
                    className="px-3 py-2 text-left text-slate-600 font-mono whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('mvd_2', 150)}
                  >
                    {item.mvd_2 ? (
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="select-all truncate" title={item.mvd_2}>{item.mvd_2}</span>
                        <button
                          type="button"
                          onClick={(e) => handleCopyText(e, item.mvd_2, item.id || item.rowIndex || index)}
                          className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                            copiedId === (item.id || item.rowIndex || index)
                              ? 'text-emerald-600 bg-emerald-50'
                              : 'text-slate-400 hover:text-blue-600 hover:bg-blue-50'
                          }`}
                          title="Sao chép MVD 2"
                        >
                          {copiedId === (item.id || item.rowIndex || index) ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td
                    className="px-3 py-2 text-center font-semibold text-slate-800 whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('ma_gian', 100)}
                  >
                    {maGian || '-'}
                  </td>
                  <td
                    className="px-3 py-2 text-center text-slate-600 font-mono whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('sku', 100)}
                  >
                    {item.sku || '-'}
                  </td>
                  <td
                    className="px-3 py-2 text-left font-bold text-indigo-700 font-mono whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('sku_ct', 140)}
                  >
                    {item.sku_ct || '-'}
                  </td>
                  <td
                    className="px-3 py-2 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('slg', 70)}
                  >
                    {formatNumber(item.slg || 1)}
                  </td>
                  <td
                    className="px-3 py-2 text-left truncate overflow-hidden text-ellipsis"
                    style={colStyle('ten_sp', 190)}
                    title={item.ten_sp || ''}
                  >
                    {item.ten_sp || '-'}
                  </td>
                  <td
                    className="px-3 py-2 text-center font-semibold whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('kho', 80)}
                  >
                    {item.kho || 'KHO'}
                  </td>
                  <td
                    className="px-3 py-2 text-center text-slate-600 whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('tinh_trang', 100)}
                  >
                    {item.tinh_trang || '-'}
                  </td>
                  <td
                    className="px-3 py-2 text-center whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('trang_thai', 100)}
                  >
                    {item.trang_thai ? (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border inline-block ${
                          isTra
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {isTra ? 'Trả' : 'Hoàn'}
                      </span>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                  <td
                    className="px-3 py-2 text-center whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('check_ngay', 100)}
                  >
                    {(() => {
                      const st = getCheckNgayStatus(item, checkNgaySet);
                      if (!st) return <span className="text-slate-300">...</span>;
                      return st === 'co' ? (
                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold border inline-block bg-emerald-50 text-emerald-700 border-emerald-200">Có</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold border inline-block bg-rose-50 text-rose-600 border-rose-200">Chưa thấy</span>
                      );
                    })()}
                  </td>
                  <td
                    className="px-3 py-2 text-left truncate text-slate-600 overflow-hidden text-ellipsis"
                    style={colStyle('sku_tong', 150)}
                    title={skuTong}
                  >
                    {skuTong}
                  </td>
                  <td
                    className="px-3 py-2 text-center whitespace-nowrap overflow-hidden text-ellipsis"
                    style={colStyle('anh', 70)}
                  >
                    {imgUrl ? (
                      <img
                        src={imgUrl}
                        alt="Ảnh"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenImagePreview(imgUrl);
                        }}
                        className="w-8 h-8 object-cover rounded-lg border border-slate-200 mx-auto hover:opacity-80 active:scale-95 transition-all shadow-xs"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-300">-</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Footer Pagination rendered in Bottom Footer */}
      <FooterPortal>
        <div className="flex items-center gap-2 sm:gap-3 text-xs shrink-0">
          <span className="text-slate-300 font-medium hidden sm:inline">•</span>
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalRows={list.length}
            pageSize={pageSize}
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setCurrentPage(1);
            }}
            onPageChange={setCurrentPage}
            pageSizeOptions={[25, 50, 100, 200, 500, 'all']}
            maxButtons={5}
          />
        </div>
      </FooterPortal>
    </div>
  );
}
