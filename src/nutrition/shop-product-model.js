// Размер упаковки и база КБЖУ независимы. Без плотности г не переводятся в мл,
// а количество штук не означает вес. Неизвестную упаковку не предлагаем.
export function shopProductMeasure(product) {
  const raw = String(product.weight?.unit || '').trim().toLowerCase().replace(/\.$/, '');
  const units = { г: ['g', 1], g: ['g', 1], кг: ['g', 1000], kg: ['g', 1000], мл: ['ml', 1], ml: ['ml', 1], л: ['ml', 1000], l: ['ml', 1000] };
  const weightUnit = Object.hasOwn(units, raw) ? units[raw] : null;
  const label = String(product.nutritionLabel || '').toLowerCase();
  const ml = /100\s*(?:мл|ml)(?![a-zа-я])/i.test(label);
  const grams = /100\s*(?:г|g)(?![a-zа-я])/i.test(label);
  const unit = ml && !grams ? 'ml' : grams && !ml ? 'g' : weightUnit?.[0] || 'g';
  const value = weightUnit ? Number(product.weight?.value) * weightUnit[1] : NaN;
  const pack = weightUnit?.[0] === unit && !(ml && grams) && Number.isFinite(value) && value > 0 && value <= 5000 ? value : null;
  return { unit, pack };
}

export function savedShopProductId(food) {
  try {
    const url = new URL(food.sourceRef);
    if (url.protocol !== 'https:' || url.hostname !== 'vkusvill.ru' || url.username || url.password || url.port) return null;
    const id = Number(url.pathname.match(/^\/goods\/(?:[a-z0-9-]+-)?(\d+)\/$/i)?.[1]);
    return Number.isSafeInteger(id) && id > 0 && id <= 999999999 ? id : null;
  } catch { return null; }
}
