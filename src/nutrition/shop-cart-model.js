// Количество упаковок и стоимость корзины не зависят от представления.
export const packsFor = (grams, p) => {
  const w = p?.weight;
  const g = !w ? 0 : ['кг', 'л'].includes(w.unit) ? w.value * 1000 : ['г', 'мл'].includes(w.unit) ? w.value : 0;
  return g > 0 ? Math.min(40, Math.max(1, Math.ceil(grams / g))) : 1;
};
export const cartTotal = items => items.reduce((sum, x) => sum + (x.status === 'ok' ? (x.product?.price || 0) * x.quantity : 0), 0);
export const changeCartItem = (items, index, change) => items.map((x, i) => i === index ? { ...x, ...change } : x);
