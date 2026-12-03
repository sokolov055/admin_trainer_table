import './menu.css';
import React, { useEffect, useState } from 'react';
import { loadApiConfig } from '../apiConfig.js';
import { IconPlus } from '../icons.jsx';
import { parseLabelVariants } from './label-model.js';
import { foodEmoji } from './today-model.js';

export function ShopSearchRow({ product, index, onOpen }) {
  const [photo, setPhoto] = useState(''), [loaded, setLoaded] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setPhoto(''); setLoaded(false); setFailed(false);
    if (product.images?.[0]) loadApiConfig().then(cfg => {
      const url = new URL('/shop/img?u=' + encodeURIComponent(product.images[0]), cfg.apiUrl).href;
      if (alive) setPhoto(url);
    }).catch(e => { console.error('Фото товара ВкусВилла', e); if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [product]);
  const kcal = parseLabelVariants(product.nutrition)[0]?.kcal;
  const weight = product.weight?.value ? `${product.weight.value} ${product.weight.unit}` : '';
  return <div className="nt-search-row" style={{ '--row-delay': `${Math.min(index, 7) * 30}ms` }}>
    <button className="nt-search-main" type="button" onClick={onOpen} aria-label={'Проверить: ' + product.name + ' · ВкусВилл'}>
      <span className={'nt-search-photo' + (photo && !loaded && !failed ? ' is-loading' : '')}>{(!photo || failed) && foodEmoji(product.name)}{photo && !failed && <img src={photo} alt="" style={{ opacity: loaded ? 1 : 0 }} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />}<small>ВВ</small></span>
      <span className="nt-search-name"><strong>{product.name}</strong><small>{[kcal != null ? `${kcal} ккал` : 'КБЖУ не указаны', weight].filter(Boolean).join(' · ')}</small></span>
      {product.price != null && <span className="nt-search-price">{product.price} ₽</span>}
    </button>
    <button type="button" className="nt-search-add" onClick={onOpen} aria-label={'Добавить упаковку: ' + product.name}><span><IconPlus size={20} /></span></button>
  </div>;
}
