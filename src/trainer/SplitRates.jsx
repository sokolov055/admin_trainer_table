import React, { useState } from 'react';
import { apiMutate } from '../api.js';
import { IconCheck, IconGift, IconUsers, IconWallet } from '../icons.jsx';
import { Panel, Note, formatMoney } from '../ui.jsx';
import { avatarTone } from './program-list-model.js';
import { PaymentAvatar } from './PackageControls.jsx';

export function shortName(c, pair) {
  const first = c.name.split(' ')[0];
  return pair.some(p => p !== c && p.name.split(' ')[0] === first) ? c.name : first;
}

function Money({ label, value, change, disabled }) {
  return <label className="rates-money">
    <span>{label}</span>
    <span><input inputMode="numeric" value={value} disabled={disabled} onChange={e => {
      if (/^\d*$/.test(e.target.value)) change(e.target.value);
    }} />₽</span>
  </label>;
}

export function SplitRates({ client, pair, clients, onSaved }) {
  const [a,b] = pair;
  const rates = client.splitRates;
  const [totalText,setTotal] = useState(String(rates?.total || client.splitUnitPrice || ''));
  const [personal,setPersonal] = useState(!!client.splitPersonal);
  const [prices,setPrices] = useState(pair.map(c => String(c.price || '')));
  const [share,setShare] = useState(rates?.first_share ? String(rates.first_share) : null);
  const [payer,setPayer] = useState(client.splitPayerRow || a.row);
  const [visit,setVisit] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const total = Number(totalText);
  const firstShare = share === null ? Math.floor(total/2) : Number(share);
  const valid = [total,...prices.map(Number),...(personal ? [firstShare,total-firstShare] : [])]
    .every(x => Number.isSafeInteger(x) && x>0);
  const ratio = valid && personal ? firstShare/total : 1;
  const options = [...pair,...clients.filter(c => !c.splitOf && !c.pairHidden && !c.members?.length && !c.online && !c.archived && !c.payer && !c.test)];
  const chosen = options.find(c => c.row===payer);
  const save = async () => {
    if (!valid || busy || (!personal && !chosen)) return;
    setBusy(true); setError('');
    try {
      await apiMutate('trainer.split.rates',{clientRow:client.row,revision:rates?.revision ?? 0,
        firstRow:a.row,secondRow:b.row,firstPrice:Number(prices[0]),secondPrice:Number(prices[1]),
        total,firstShare,payerRow:personal ? null : payer});
      onSaved();
    } catch (err) { setError(err.message || 'Условия не сохранились. Обновите карточку.'); }
    finally { setBusy(false); }
  };
  const preview = personal ? (visit===null ? pair : [pair[visit]]) : chosen ? [chosen] : [];
  return <fieldset className="rates" disabled={busy}>
    <Panel pad className="rates-top">
      <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true">
        <circle cx="48" cy="48" r="39" fill="none" strokeWidth="10" stroke={'var(--ava-'+avatarTone(b.name)+')'}/>
        <circle cx="48" cy="48" r="39" fill="none" strokeWidth="10" transform="rotate(-90 48 48)" pathLength="100"
          stroke={personal?'var(--ava-'+avatarTone(a.name)+')':'var(--accent-fill)'} strokeDasharray={ratio*100+' 100'} />
        <IconUsers x="34" y="34" size={28} />
      </svg>
      <Money label="За двоих" value={totalText} change={setTotal} />
    </Panel>
    <div className="rates-grid">{pair.map((c,i)=><Panel pad key={c.row}>
      <div className="rates-name" title={c.name}><PaymentAvatar name={c.name}/><strong>{shortName(c,pair)}</strong></div>
      <Money label="Лично" value={prices[i]} change={v=>setPrices(prices.map((old,k)=>i===k?v:old))}/>
    </Panel>)}</div>
    <Panel pad>
      <div className="pkg-tabs">
        <button type="button" aria-pressed={!personal} onClick={()=>setPersonal(false)}><IconWallet size={16}/>Общий</button>
        <button type="button" aria-pressed={personal} onClick={()=>setPersonal(true)}>Раздельно</button>
      </div>
      {personal ? <div className="rates-grid">
        <Money label={shortName(a,pair)} value={share ?? (total ? String(firstShare) : '')} change={setShare}/>
        <Money label={shortName(b,pair)} value={valid?String(total-firstShare):'—'} disabled/>
      </div> : <label className="field"><span className="field__label">Плательщик</span>
        <select className="field__input" value={payer} onChange={e=>setPayer(Number(e.target.value))}>
          {!chosen && <option value={payer}>Выберите плательщика</option>}
          {options.map(c=><option key={c.row} value={c.row}>{c.name}</option>)}
        </select>
      </label>}
    </Panel>
    <strong>После занятия</strong>
    <div className="pkg-tabs rates-visits">
      <button type="button" aria-pressed={visit===null} onClick={()=>setVisit(null)}>Вместе</button>
      {pair.map((c,i)=><button key={c.row} type="button" aria-pressed={visit===i} onClick={()=>setVisit(i)}>{shortName(c,pair)}</button>)}
    </div>
    <div aria-live="polite">
      {!valid ? <Note tone="info">Укажите цены в целых рублях. Обе доли должны быть больше нуля.</Note> :
        preview.map(c=>{
          const fee=visit!==null?Number(prices[visit]):!personal?total:c.row===a.row?firstShare:total-firstShare;
          const balance=personal||!pair.includes(c)?c.balance:client.splitAccountBalance;
          const free=personal ? client.splitPersonal && c.freeCount : !client.splitPersonal && client.splitFreeTrainingsLeft;
          return <div key={c.row} className="pkg-line rates-preview"><span><PaymentAvatar name={c.name}/>{c.name}</span>
            <div>{free ? <strong><IconGift size={16}/> −1 · 0 ₽</strong> : <strong>−{formatMoney(fee)}</strong>}
              <div className="small muted">Остаток {formatMoney(balance-(free?0:fee))}</div></div>
          </div>;
        })}
    </div>
    {error && <Note tone="critical">{error}</Note>}
    <button className="button button--primary button--block" type="button" disabled={!valid || (!personal && !chosen)} onClick={save}>
      <IconCheck size={18}/>{busy?'Сохраняем…':'Сохранить условия'}
    </button>
  </fieldset>;
}
