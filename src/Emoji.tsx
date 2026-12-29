import { useEffect, useState } from 'react';

type Item = { id: string; pack: string; alt: string; thumb: string };
export default function Emoji({ api, onPick }: { api: (path: string, init?: RequestInit) => Promise<any>; onPick: (code: string) => void }) {
  const [items, setItems] = useState<Item[]>([]), [link, setLink] = useState(''), [pack, setPack] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<any>) => { setBusy(true); setError(''); try { await fn(); setItems(await api('emoji')); } catch (e: any) { setError(e.message); } finally { setBusy(false); } };
  useEffect(() => { run(async () => {}); }, []);
  const packs = [...new Set(items.map((x) => x.pack))];
  const current = packs.includes(pack) ? pack : packs[0];
  return (
    <details className="card">
      <summary>Премиум-эмодзи</summary>
      <div className="line">
        <input className="grow" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://t.me/addemoji/…" />
        <button disabled={busy || !link} onClick={() => run(async () => { setPack((await api('emoji', { method: 'POST', body: JSON.stringify({ link }) })).pack); setLink(''); })}>Добавить</button>
      </div>
      {error && <small role="alert">{error}</small>}
      {!!packs.length && <div className="line">
        <select className="grow" value={current} onChange={(e) => setPack(e.target.value)}>{packs.map((p) => <option key={p}>{p}</option>)}</select>
        <button disabled={busy} onClick={() => run(() => api('emoji/' + current, { method: 'DELETE' }))}>Убрать набор</button>
      </div>}
      <div className="emojis">{items.filter((x) => x.pack === current).map((x) => (
        <button key={x.id} title={x.alt} onClick={() => onPick(`![${x.alt}](tg://emoji?id=${x.id})`)}>
          {x.thumb ? <img src={'/uploads/tg-' + x.thumb} alt={x.alt} loading="lazy" /> : x.alt}
        </button>
      ))}</div>
      <small>Эмодзи встаёт в поле, где ты печатал последним: текст поста или название кнопки.</small>
    </details>
  );
}
