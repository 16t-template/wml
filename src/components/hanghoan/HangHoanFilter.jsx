import React, { useState } from 'react';
import SearchSelect from '../common/SearchSelect';
import SavedFilters from '../common/SavedFilters';
import {
  Table as TableIcon,
  LayoutGrid,
  RotateCw,
  Search,
  X,
  Camera,
  Plus,
  QrCode,
  FileSpreadsheet,
  FileCode2,
  Trash2,
  Filter,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { toYMD, shiftDate } from '../../utils/dateUtils';
import DateRangePicker from '../common/DateRangePicker';

import ClearFiltersButton from '../common/ClearFiltersButton';

const Count = ({ n }) =>
  n === undefined ? null : <span className="ml-1 text-[10px] font-medium text-slate-400">{n.toLocaleString('vi-VN')}</span>;

export default function HangHoanFilter(props) {
  const {
    // New unified props
    filters = {},
    setFilters,
    khoList = [],
    maGianList = [],
    mvdPrefixList = [], // [[đầu mã, số dòng]]
    skuOptions = [],
    filterCounts = {}, // { kho, trangThai, coSku }: { giá trị: số dòng }
    totalCount,
    selectedCount = 0,
    onDeleteSelected = () => {},
    onReload,
    onClearFilters,
    onOpenCreate,
    onStartScanMvd,
    onScanFilterQr,
    onExportSkuTong,
    onExportFull,
    onExportMisa,
    loading = false,
    viewMode = 'table',
    setViewMode = () => {},

    // Legacy individual props
    statsCount,
    onRefresh,
    onSetToday,
    fromDate,
    setFromDate,
    toDate,
    setToDate,
    onShiftDate,
    khoFilter,
    setKhoFilter,
    trangThaiFilter,
    setTrangThaiFilter,
    maGianFilter,
    setMaGianFilter,
    gianHangOptions,
    searchQuery,
    setSearchQuery,
    onOpenNewDrawer,
    onOpenContinuousScan,
    onOpenSearchScan,
    onExportExcelMvd,
  } = props;

  const [isFilterOpen, setIsFilterOpen] = useState(false);

  const count = typeof totalCount === 'number' ? totalCount : (typeof statsCount === 'number' ? statsCount : 0);
  const currentFrom = fromDate ?? filters.from ?? '';
  const currentTo = toDate ?? filters.to ?? '';
  const currentKho = khoFilter ?? filters.kho ?? '';
  const currentTrangThai = trangThaiFilter ?? filters.trangThai ?? '';
  const currentMaGian = maGianFilter ?? filters.maGian ?? '';
  const currentMvdPrefix = filters.mvdPrefix ?? '';
  const currentPrefixLen = filters.mvdPrefixLen ?? 1;
  const currentCoSku = filters.coSku ?? '';
  const currentSku = filters.sku ?? '';
  const currentSearch = searchQuery ?? filters.search ?? '';
  const stores = gianHangOptions || maGianList || [];

  const todayStr = toYMD(new Date());

  const handleToday = () => {
    if (onSetToday) {
      onSetToday();
    } else if (setFilters) {
      setFilters((prev) => ({ ...prev, from: todayStr, to: todayStr }));
    }
  };

  const handleRefresh = onRefresh || onReload || (() => {});
  const handleOpenCreate = onOpenCreate || onOpenNewDrawer || (() => {});
  const handleContinuousScan = onStartScanMvd || onOpenContinuousScan || (() => {});
  const handleSearchScan = onScanFilterQr || onOpenSearchScan || (() => {});
  const handleExportFull = onExportFull || onExportExcelMvd || (() => {});
  const handleExportSku = onExportSkuTong || (() => {});
  const handleExportMisaAction = onExportMisa || (() => {});

  const updateKho = (k) => {
    if (setKhoFilter) setKhoFilter(k);
    if (setFilters) setFilters((prev) => ({ ...prev, kho: k }));
  };

  const updateTrangThai = (st) => {
    if (setTrangThaiFilter) setTrangThaiFilter(st);
    if (setFilters) setFilters((prev) => ({ ...prev, trangThai: st }));
  };

  const updateMaGian = (mg) => {
    if (setMaGianFilter) setMaGianFilter(mg);
    if (setFilters) setFilters((prev) => ({ ...prev, maGian: mg }));
  };

  // Các lọc được lưu theo tên (không gồm ngày và từ khóa)
  const savedField = (key, extra) => ({
    key,
    value: filters?.[key] ?? '',
    set: (v) => setFilters?.((prev) => ({ ...prev, [key]: v })),
    ...extra,
  });
  const savedFields = [
    savedField('kho'),
    savedField('trangThai'),
    savedField('maGian'),
    savedField('mvdPrefix'),
    savedField('mvdPrefixLen', { value: filters?.mvdPrefixLen ?? 1, empty: 1, minor: true }),
    savedField('coSku', { label: (v) => (v === 'co' ? 'Có SKU' : 'Không SKU') }),
    savedField('sku'),
  ];

  const updateMvdPrefix = (v) => setFilters?.((prev) => ({ ...prev, mvdPrefix: v.trim().toUpperCase() }));
  // Đổi số ký tự thì nhóm cũ không còn khớp nên bỏ luôn đầu mã đang chọn
  const updatePrefixLen = (n) =>
    setFilters?.((prev) => ({ ...prev, mvdPrefixLen: Math.min(10, Math.max(1, n)), mvdPrefix: '' }));
  // "Không có SKU" và SKU cụ thể loại trừ nhau
  const updateCoSku = (v) => setFilters?.((prev) => ({ ...prev, coSku: v, sku: v === 'khong' ? '' : prev.sku }));
  const updateSku = (v) =>
    setFilters?.((prev) => ({ ...prev, sku: v, coSku: v && prev.coSku === 'khong' ? '' : prev.coSku }));

  const updateSearch = (s) => {
    if (setSearchQuery) setSearchQuery(s);
    if (setFilters) setFilters((prev) => ({ ...prev, search: s }));
  };

  const updateFrom = (v) => {
    if (setFromDate) setFromDate(v);
    if (setFilters) setFilters((prev) => ({ ...prev, from: v }));
  };

  const updateTo = (v) => {
    if (setToDate) setToDate(v);
    if (setFilters) setFilters((prev) => ({ ...prev, to: v }));
  };

  // --- Single Stepper Logic ---
  const isSingleDay = currentFrom === currentTo;
  
  const formatDateDisplay = (d) => {
    if (!d) return '';
    if (d === todayStr) return 'Hôm nay';
    const parts = d.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
    return d;
  };

  const dateDisplay = !currentFrom && !currentTo
    ? 'Mọi ngày'
    : isSingleDay 
    ? formatDateDisplay(currentFrom)
    : `${formatDateDisplay(currentFrom)} - ${formatDateDisplay(currentTo)}`;

  const shiftDuration = isSingleDay 
    ? 1 
    : Math.round((new Date(currentTo) - new Date(currentFrom)) / (1000 * 60 * 60 * 24)) + 1;

  const handleStepDate = (direction) => {
     const days = shiftDuration * direction;
     if (onShiftDate) {
       if (setFilters) {
         setFilters((prev) => ({
           ...prev,
           from: shiftDate(currentFrom, days),
           to: shiftDate(currentTo, days)
         }));
       }
     } else if (setFilters) {
       setFilters((prev) => ({
         ...prev,
         from: shiftDate(currentFrom, days),
         to: shiftDate(currentTo, days)
       }));
     } else {
       if (setFromDate) setFromDate(shiftDate(currentFrom, days));
       if (setToDate) setToDate(shiftDate(currentTo, days));
     }
  };

  const setQuickDate = (range) => {
    const today = new Date();
    let from, to;
    if (range === 'today') {
      from = todayStr;
      to = from;
    } else if (range === 'yesterday') {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      from = toYMD(y);
      to = from;
    } else if (range === 'thisWeek') {
      const day = today.getDay();
      const diff = today.getDate() - day + (day === 0 ? -6 : 1);
      const startOfWeek = new Date(today.setDate(diff));
      from = toYMD(startOfWeek);
      const endOfWeek = new Date(startOfWeek);
      endOfWeek.setDate(endOfWeek.getDate() + 6);
      to = toYMD(endOfWeek);
    } else if (range === 'lastWeek') {
      const day = today.getDay();
      const diff = today.getDate() - day + (day === 0 ? -6 : 1) - 7;
      const startOfLastWeek = new Date(today.setDate(diff));
      from = toYMD(startOfLastWeek);
      const endOfLastWeek = new Date(startOfLastWeek);
      endOfLastWeek.setDate(endOfLastWeek.getDate() + 6);
      to = toYMD(endOfLastWeek);
    } else if (range === 'thisMonth') {
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      from = toYMD(startOfMonth);
      to = toYMD(endOfMonth);
    }
    
    if (setFilters) setFilters(prev => ({ ...prev, from, to }));
    if (setFromDate) setFromDate(from);
    if (setToDate) setToDate(to);
  };

  // Check if any advanced filters are active to highlight the filter button
  const hasAdvancedFilters =
    currentKho !== '' ||
    currentTrangThai !== '' ||
    currentMaGian !== '' ||
    currentMvdPrefix !== '' ||
    currentCoSku !== '' ||
    currentSku !== '';

  // Bỏ lọc: về mặc định như lúc mới mở (hôm nay, không lọc kho / trạng thái / gian / tìm kiếm)
  const handleClearFilters =
    onClearFilters ||
    (setFilters
      ? () => setFilters((prev) => ({ ...prev, from: todayStr, to: todayStr, kho: '', maGian: '', trangThai: '', mvdPrefix: '', mvdPrefixLen: 1, coSku: '', sku: '', search: '' }))
      : null);
  const filtersActive = hasAdvancedFilters || !!currentSearch || currentFrom !== todayStr || currentTo !== todayStr;

  return (
    <div className="p-2.5 sm:p-3 border-b border-slate-200 bg-white rounded-2xl shadow-xs relative">
      {/* Main Toolbar */}
      <div className="flex flex-wrap items-center gap-2 lg:gap-3">
        {/* 1. Tìm kiếm */}
        <div className="relative flex-1 min-w-[200px] lg:min-w-[250px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck="false" data-form-type="other"
            value={currentSearch}
            onChange={(e) => updateSearch(e.target.value)}
            placeholder="Tìm MVD, Gian, SKU, Tình trạng..."
            className="w-full pl-9 pr-16 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-blue-500/20 outline-none focus:bg-white transition-all font-medium"
          />
          <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
            {currentSearch && (
              <button
                type="button"
                onClick={() => updateSearch('')}
                className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                title="Xóa tìm kiếm"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleSearchScan}
              className="p-1 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
              title="Quét mã MVD tìm kiếm"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2. Số đơn */}
        <div className="text-[11px] font-bold text-slate-600 uppercase tracking-tight bg-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-200 shrink-0">
          <span className="hidden sm:inline">SỐ ĐƠN: </span>{Number(count).toLocaleString('vi-VN')}
        </div>

        {/* 3. Load */}
        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          className="p-1.5 lg:p-1.5 bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200 transition-colors border border-slate-200/60 cursor-pointer shrink-0"
          title="Tải lại dữ liệu"
        >
          <RotateCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>

        {handleClearFilters && <ClearFiltersButton onClick={handleClearFilters} active={filtersActive} />}

        {/* 4. Ngày (Single Stepper) */}
        <div className="flex items-center shrink-0">
           <button 
             type="button"
             onClick={() => handleStepDate(-1)} 
             className="w-7 h-8 flex items-center justify-center bg-slate-100 border border-slate-200 border-r-0 rounded-l-lg text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors cursor-pointer"
             title="Lùi thời gian"
           >
             <ChevronLeft className="w-4 h-4"/>
           </button>
           <DateRangePicker
             from={currentFrom}
             to={currentTo}
             onChange={({ from, to }) => {
               updateFrom(from);
               updateTo(to);
             }}
             title="Nhấn để chọn ngày"
             triggerContent={dateDisplay}
             triggerClassName="h-8 px-1.5 sm:px-3 flex items-center justify-center bg-slate-50 border border-slate-200 text-[11px] font-bold text-indigo-700 min-w-[80px] sm:min-w-[110px] text-center cursor-pointer hover:bg-indigo-50 transition-colors"
           />
           <button 
             type="button"
             onClick={() => handleStepDate(1)} 
             className="w-7 h-8 flex items-center justify-center bg-slate-100 border border-slate-200 border-l-0 rounded-r-lg text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors cursor-pointer"
             title="Tiến thời gian"
           >
             <ChevronRight className="w-4 h-4"/>
           </button>
        </div>

        {/* 5. Thao tác nhanh: đặt cạnh bộ lọc để thanh công cụ gọn hơn */}
        <button
          type="button"
          onClick={handleContinuousScan}
          className="h-8 w-9 sm:w-auto sm:px-3 flex items-center justify-center gap-1.5 bg-violet-600 text-white font-bold rounded-lg text-xs hover:bg-violet-700 active:scale-[0.98] transition-all shadow-xs cursor-pointer shrink-0"
          title="Quét MVD"
        >
          <QrCode className="w-4 h-4" />
          <span className="hidden sm:inline">Quét MVD</span>
        </button>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="h-8 w-9 sm:w-auto sm:px-3 flex items-center justify-center gap-1.5 bg-indigo-600 text-white font-bold rounded-lg text-xs hover:bg-indigo-700 active:scale-[0.98] transition-all shadow-xs cursor-pointer shrink-0"
          title="Thêm mới"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">Thêm mới</span>
        </button>

        {/* 6. Lọc nâng cao Button */}
        <button 
          type="button"
          onClick={() => setIsFilterOpen(!isFilterOpen)} 
          className={`flex items-center gap-1.5 h-8 px-3 border rounded-lg text-xs font-bold transition-colors shrink-0 cursor-pointer ${
            hasAdvancedFilters 
              ? 'bg-blue-50 border-blue-300 text-blue-700 hover:bg-blue-100' 
              : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
          }`}
          title="Bộ lọc nâng cao"
        >
           <Filter className="w-3.5 h-3.5" />
           <span className="hidden sm:inline">Lọc</span>
           {hasAdvancedFilters && <span className="w-2 h-2 rounded-full bg-rose-500 ml-0.5"></span>}
        </button>

        {/* 7. Kiểu xem Bảng/Thẻ */}
        <button
          type="button"
          onClick={() => setViewMode(viewMode === 'table' ? 'card' : 'table')}
          className="p-1.5 lg:p-1.5 bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200 transition-colors border border-slate-200/60 cursor-pointer shrink-0"
          title={viewMode === 'table' ? 'Chuyển sang dạng Thẻ' : 'Chuyển sang dạng Bảng'}
        >
          {viewMode === 'table' ? <LayoutGrid className="w-4 h-4" /> : <TableIcon className="w-4 h-4" />}
        </button>

      </div>

      {/* Export and Delete buttons (Only show if items are selected) */}
      {selectedCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onDeleteSelected}
            className="flex items-center justify-center gap-1.5 bg-rose-600 text-white font-bold px-3.5 py-1.5 rounded-lg text-xs hover:bg-rose-700 transition-all shadow-xs cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Xóa ({selectedCount})</span>
          </button>

          <button
            type="button"
            onClick={handleExportFull}
            className="flex items-center justify-center gap-1.5 bg-emerald-600 text-white font-bold px-3.5 py-1.5 rounded-lg text-xs hover:bg-emerald-700 transition-all shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel Full</span>
          </button>

          <button
            type="button"
            onClick={handleExportSku}
            className="flex items-center justify-center gap-1.5 bg-teal-600 text-white font-bold px-3.5 py-1.5 rounded-lg text-xs hover:bg-teal-700 transition-all shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel SKU Tổng</span>
          </button>

          <button
            type="button"
            onClick={handleExportMisaAction}
            className="flex items-center justify-center gap-1.5 bg-amber-500 text-white font-bold px-4 py-1.5 rounded-lg text-xs hover:bg-amber-600 transition-all shadow-xs cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>MISA</span>
          </button>
        </div>
      )}

      {/* OVERLAY FILTER DRAWER */}
      {isFilterOpen && (
        <div className="absolute top-12 right-2 lg:right-6 w-[min(420px,calc(100vw-2rem))] bg-white rounded-xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.3)] border border-slate-200 z-50 p-4 space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
           <div className="flex justify-between items-center mb-1 border-b border-slate-100 pb-2">
             <h3 className="font-bold text-slate-800 text-sm flex items-center gap-1.5">
               <Filter className="w-4 h-4 text-indigo-600" />
               Bộ lọc nâng cao
             </h3>
             <button 
               onClick={() => setIsFilterOpen(false)} 
               className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
             >
               <X className="w-4 h-4"/>
             </button>
           </div>
           
           <div className="space-y-4">
              {/* Chọn khoảng ngày bằng lịch hai tháng */}
              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wide">Khoảng thời gian</label>
                <DateRangePicker
                  from={currentFrom}
                  to={currentTo}
                  onChange={({ from, to }) => {
                    updateFrom(from);
                    updateTo(to);
                  }}
                  triggerClassName="w-full h-8 px-3 flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-700 hover:bg-white"
                />
              </div>

             <div className="grid grid-cols-2 gap-3">
             {/* Chọn Kho */}
             <div>
               <label className="block text-[10.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wide">Kho</label>
               <div className="flex flex-wrap gap-1.5">
                 {['', 'KHO', 'BH'].map(k => (
                   <button 
                     key={k} 
                     onClick={() => updateKho(k)} 
                     className={`px-2 py-1.5 rounded-lg text-[11px] whitespace-nowrap border transition-all cursor-pointer ${
                       currentKho === k 
                         ? 'bg-blue-50 border-blue-300 text-blue-700 font-bold shadow-xs' 
                         : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 font-medium'
                     }`}
                   >
                     {k || 'Tất cả'}
                     <Count n={filterCounts.kho?.[k]} />
                   </button>
                 ))}
               </div>
             </div>

             {/* Chọn Trạng thái */}
             <div>
               <label className="block text-[10.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wide">Trạng thái</label>
               <div className="flex flex-wrap gap-1.5">
                 {['', 'Hoàn', 'Trả'].map(st => (
                   <button 
                     key={st} 
                     onClick={() => updateTrangThai(st)} 
                     className={`px-2 py-1.5 rounded-lg text-[11px] whitespace-nowrap border transition-all cursor-pointer ${
                       currentTrangThai === st 
                         ? 'bg-blue-50 border-blue-300 text-blue-700 font-bold shadow-xs' 
                         : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 font-medium'
                     }`}
                   >
                     {st || 'Tất cả'}
                     <Count n={filterCounts.trangThai?.[st]} />
                   </button>
                 ))}
               </div>
             </div>

             </div>

             {/* Ký tự đầu MVD */}
             <div>
               <div className="flex items-center justify-between mb-1.5">
                 <label className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wide">Ký tự đầu MVD</label>
                 <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                   <span>Số ký tự</span>
                   <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden font-bold text-slate-700">
                     <button
                       type="button"
                       onClick={() => updatePrefixLen(currentPrefixLen - 1)}
                       disabled={currentPrefixLen <= 1}
                       className="w-7 h-7 bg-slate-50 hover:bg-slate-100 disabled:opacity-40"
                       title="Bớt 1 ký tự"
                     >
                       -
                     </button>
                     <span className="w-7 text-center">{currentPrefixLen}</span>
                     <button
                       type="button"
                       onClick={() => updatePrefixLen(currentPrefixLen + 1)}
                       disabled={currentPrefixLen >= 10}
                       className="w-7 h-7 bg-slate-50 hover:bg-slate-100 disabled:opacity-40"
                       title="Thêm 1 ký tự"
                     >
                       +
                     </button>
                   </div>
                 </div>
               </div>
               <div className="flex flex-wrap items-center gap-1.5">
                 <input
                   type="text" autoComplete="off" spellCheck="false"
                   value={currentMvdPrefix}
                   onChange={(e) => updateMvdPrefix(e.target.value)}
                   placeholder="vd: SPX"
                   className="w-24 h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold uppercase placeholder:normal-case outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20"
                 />
                 {mvdPrefixList.map(([p, n]) => (
                   <button
                     key={p}
                     type="button"
                     onClick={() => updateMvdPrefix(currentMvdPrefix === p ? '' : p)}
                     className={`px-2 py-1.5 rounded-lg text-[11px] border transition-all cursor-pointer ${
                       currentMvdPrefix === p
                         ? 'bg-blue-50 border-blue-300 text-blue-700 font-bold shadow-xs'
                         : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 font-medium'
                     }`}
                   >
                     {p} <span className="text-slate-400">{n}</span>
                   </button>
                 ))}
               </div>
             </div>

             {/* Có SKU hay không */}
             <div>
               <label className="block text-[10.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wide">SKU</label>
               <div className="flex flex-wrap gap-1.5">
                 {[['', 'Tất cả'], ['co', 'Có SKU'], ['khong', 'Không có SKU']].map(([val, label]) => (
                   <button
                     key={val || 'all'}
                     type="button"
                     onClick={() => updateCoSku(val)}
                     className={`px-2 py-1.5 rounded-lg text-[11px] whitespace-nowrap border transition-all cursor-pointer ${
                       currentCoSku === val
                         ? 'bg-blue-50 border-blue-300 text-blue-700 font-bold shadow-xs'
                         : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 font-medium'
                     }`}
                   >
                     {label}
                     <Count n={filterCounts.coSku?.[val]} />
                   </button>
                 ))}
               </div>
             </div>

             <div className="grid grid-cols-2 gap-3">
             {/* SKU cụ thể */}
             <div>
               <label className="block text-[10.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wide">SKU cụ thể</label>
               <SearchSelect
                 value={currentSku}
                 onChange={updateSku}
                 options={skuOptions}
                 placeholder="Gõ SKU / SKU CT..."
                 allLabel="Tất cả SKU"
               />
             </div>

             {/* Chọn Gian hàng */}
             <div>
               <label className="block text-[10.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wide">Gian hàng</label>
               <SearchSelect
                 value={currentMaGian}
                 onChange={updateMaGian}
                 options={stores}
                 placeholder="-- Tất cả gian hàng --"
               />
             </div>
             </div>
           </div>

           {setFilters && <SavedFilters storageKey="hh_saved_filters" fields={savedFields} />}

           {/* Footer Action */}
           <div className="mt-2 pt-3 border-t border-slate-100 flex justify-end">
             <button 
               onClick={() => {
                 updateKho('');
                 updateTrangThai('');
                 updateMaGian('');
                 updatePrefixLen(1);
                 updateCoSku('');
                 updateSku('');
                 handleToday();
               }} 
               className="text-[11px] text-slate-500 hover:text-rose-600 font-medium px-3 py-1.5 rounded hover:bg-rose-50 transition-colors cursor-pointer"
             >
               Xóa bộ lọc
             </button>
             <button 
               onClick={() => setIsFilterOpen(false)} 
               className="text-[11px] bg-indigo-600 text-white font-bold px-4 py-1.5 rounded-lg shadow-xs hover:bg-indigo-700 transition-colors ml-2 cursor-pointer"
             >
               Đóng
             </button>
           </div>
        </div>
      )}
    </div>
  );
}
