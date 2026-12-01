import { currentApiUrl, loadApiConfig } from '../apiConfig.js';
import { getToken } from '../session.js';
import { getInitData } from '../telegram.js';
export const MEDIA_LIMIT = { photo:20, document:100, voice:20, video:100, round:100 };
export function validateMedia(file, kind) {
  if (!file?.size) throw new Error('Файл пустой. Выберите другой.');
  if (!MEDIA_LIMIT[kind] || file.size > MEDIA_LIMIT[kind]*1024*1024) throw new Error(`Не больше ${MEDIA_LIMIT[kind] || 20} МБ. Выберите файл поменьше.`);
}
export async function mediaRequest(method, path, base = {}, { body, signal, onProgress, kind } = {}) {
  await loadApiConfig();
  const token = getToken();
  const query = new URLSearchParams(Object.entries(base).filter(([,v])=>v !== undefined));
  if (body) { validateMedia(body,kind); query.set('kind',kind); query.set('size',String(body.size)); }
  const url = currentApiUrl().replace(/\/$/,'') + '/chat-media/' + path + '?' + query;
  return new Promise((resolve,reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open(method,url);
    xhr.timeout = 300000;
    xhr.setRequestHeader('Authorization','Bearer '+token);
    xhr.setRequestHeader('X-Init-Data',getInitData() || '');
    if (body) { xhr.setRequestHeader('Content-Type','application/octet-stream'); xhr.setRequestHeader('X-File-Name',encodeURIComponent(body.name || 'Вложение')); }
    xhr.responseType = method === 'GET' ? 'blob' : 'json';
    if (onProgress) xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(Math.round(e.loaded/e.total*100)); };
    const finish = fn => value => { signal?.removeEventListener('abort',abort); fn(value); };
    const fail = finish(reject), done = finish(resolve);
    xhr.onload = async () => {
      if (getToken() !== token) return fail(new Error('Вход изменился. Откройте чат заново.'));
      if (xhr.status < 200 || xhr.status >= 300 || (method !== 'GET' && xhr.response?.ok !== true)) {
        let error = xhr.response;
        if (error instanceof Blob) { try { error = JSON.parse(await error.text()); } catch {} }
        return fail(Object.assign(new Error(error?.error || 'Не удалось передать файл. Повторите отправку.'),{code:error?.code || xhr.status}));
      }
      done(method === 'GET' ? xhr.response : xhr.response?.data);
    };
    xhr.onerror = () => fail(new Error('Нет связи с сервером. Проверьте интернет и повторите.'));
    xhr.ontimeout = () => fail(new Error('Сервер долго не отвечает. Повторите отправку.'));
    xhr.onabort = () => fail(Object.assign(new Error('Загрузка отменена.'),{name:'AbortError'}));
    if (signal?.aborted) return fail(Object.assign(new Error('Загрузка отменена.'),{name:'AbortError'}));
    signal?.addEventListener('abort',abort,{once:true});
    xhr.send(body || null);
  });
}
