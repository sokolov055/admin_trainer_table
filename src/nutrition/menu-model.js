import { shoppingList } from './match.js';

// Сначала складываем порции одинаковых блюд за неделю, затем считаем кастрюли.
export function menuShopping(dishes, pantry = []) {
  const combined = new Map();
  for (const dish of dishes) {
    if (!dish.recipe?.items?.length) continue;
    const key = dish.recipe.id;
    const prev = combined.get(key);
    combined.set(key, { recipe: dish.recipe, servings: (prev?.servings || 0) + (dish.servings || 1) });
  }
  return shoppingList([...combined.values()], pantry);
}
