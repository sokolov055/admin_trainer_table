const units = { г: ['g', 1], g: ['g', 1], кг: ['g', 1000], kg: ['g', 1000], мл: ['ml', 1], ml: ['ml', 1], л: ['ml', 1000], l: ['ml', 1000] };
// Вес в ответе аналогов может быть округлённым. Явный размер упаковки
// в названии точнее; граммы и миллилитры при замене не смешиваем.
export function cartPack(product) {
  const name = String(product?.name || '').replace(/&nbsp;|&#160;/gi, ' ');
  const matches = [...name.matchAll(/(?:^|[\s,;(])(\d+(?:[.,]\d+)?)\s*(мл|ml|кг|kg|г|g|л|l)(?![a-zа-яё])/gi)];
  const match = matches.length === 1 && !/\d\s*[xх×*]|[xх×*]\s*\d/i.test(name) ? matches[0] : null;
  const rawUnit = match ? match[2].toLowerCase() : String(product?.weight?.unit || '').trim().toLowerCase().replace(/\.$/, '');
  const unit = Object.hasOwn(units, rawUnit) ? units[rawUnit] : null;
  const value = Number(match ? match[1].replace(',', '.') : product?.weight?.value) * (unit?.[1] || 1);
  return unit && Number.isFinite(value) && value > 0 ? { value, unit: unit[0] } : null;
}
const count = value => Math.min(40, Math.max(1, Math.ceil(value - 1e-9)));
// Исходная потребность списка; при неизвестном размере — одна упаковка.
export const packsFor = (amount, product) => { const pack = cartPack(product); return pack ? count(amount / pack.value) : 1; };
export function replacementQuantity(previous, product, originalAmount) {
  const before = cartPack(previous?.product), after = cartPack(product);
  if (before && after && before.unit === after.unit && Number.isFinite(previous.quantity) && previous.quantity > 0) return count(before.value * previous.quantity / after.value);
  return packsFor(originalAmount, product);
}
export const cartTotal = items => items.reduce((sum, x) => sum + (x.status === 'ok' ? (x.product?.price || 0) * x.quantity : 0), 0);
export const changeCartItem = (items, index, change) => items.map((x, i) => i === index ? { ...x, ...change } : x);
