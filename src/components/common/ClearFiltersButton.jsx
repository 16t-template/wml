import React from 'react';
import { FilterX } from 'lucide-react';

/**
 * Nút "Bỏ lọc" dùng chung cho mọi module: đưa bộ lọc về mặc định như lúc mới mở trang.
 * active = đang có lọc khác mặc định -> nút nổi màu để dễ thấy.
 */
export default function ClearFiltersButton({ onClick, active = true, className = '', label = 'Bỏ lọc' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Bỏ lọc - về bộ lọc mặc định như lúc mới mở"
      className={`h-8 px-2.5 shrink-0 flex items-center gap-1.5 rounded-lg border text-xs font-bold transition-colors ${
        active
          ? 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100'
          : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700'
      } ${className}`}
    >
      <FilterX className="w-3.5 h-3.5" />
      {label}
    </button>
  );
}
