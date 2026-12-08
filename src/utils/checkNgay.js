// Trạng thái đối chiếu với sheet CHECK_NGAY: MVD / MVD 2 / MDH có trong cột MVD trả hoặc MDH trả
// Trả về null khi chưa tải xong dữ liệu CHECK_NGAY.
export function getCheckNgayStatus(item, checkNgaySet) {
  if (!checkNgaySet) return null;
  const keys = [item?.mvd, item?.mvd_2, item?.id_dh]
    .map((v) => (v ?? '').toString().trim().toUpperCase())
    .filter(Boolean);
  return keys.some((k) => checkNgaySet.has(k)) ? 'co' : 'chua';
}
