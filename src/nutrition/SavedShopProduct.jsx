import React, { useEffect, useState } from 'react';
import { apiPublic } from '../api.js';
import { savedShopProductId } from './shop-product-model.js';
import { ShopProductCard } from './ShopProductCard.jsx';

// Сохранённый товар открывается той же карточкой; старые подтверждённые цифры
// остаются выбранными, загрузка галереи не заменяет их большинством магазина.
const fallback = food => ({ id: savedShopProductId(food), name: food.name, nutritionLabel: 'в 100 ' + (food.unit === 'ml' ? 'мл' : 'г'), nutrition: `белки ${food.protein} г, жиры ${food.fat} г, углеводы ${food.carbs} г; ${food.kcal} ккал`, weight: food.piece ? { value: food.piece, unit: food.unit === 'ml' ? 'мл' : 'г' } : null, images: [] });
export function SavedShopProduct({ food, amount, ...props }) {
  const [product, setProduct] = useState(() => fallback(food)), [error, setError] = useState(null), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(null);
    const id = savedShopProductId(food);
    Promise.resolve().then(() => {
      if (!id) throw new Error('Не удалось определить товар. Вернитесь в поиск ВкусВилла и выберите его заново.');
      return apiPublic('shop.details', { id });
    }).then(r => {
      if (!r.product) throw new Error('Товар недоступен. Попробуйте ещё раз.');
      if (alive) setProduct(r.product);
    }).catch(e => { console.error('Не удалось открыть товар ВкусВилла', e); if (alive) setError(new Error('Не удалось загрузить фото и варианты. Сохранённые цифры доступны. Повторите загрузку.')); });
    return () => { alive = false; };
  }, [food, attempt]);
  return <ShopProductCard product={product} initialFood={food} initialAmount={amount} loadError={error} onReload={() => setAttempt(x => x + 1)} {...props} />;
}
