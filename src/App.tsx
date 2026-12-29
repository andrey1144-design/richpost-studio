import { useEffect, useRef, useState } from 'react';
import type { Btn, Post } from '../shared/types.ts';
import { toHtml, plainLength } from '../shared/markdown.ts';
import { article, plain } from '../shared/rich.ts';
import Preview from './Preview.tsx';
import Emoji from './Emoji.tsx';

const blank = (): Post => ({ title: 'Новый пост', text: '', image: '', channel: '', buttons: [] });
const types = { url: 'Ссылка', mention: 'Пользователь', copy: 'Копировать текст', swap: 'Заменить картинку', next: 'Следующая картинка', post: 'Открыть другой экран' };
const marks = [['Ж', '**', '**'], ['К', '*', '*'], ['Ч', '__', '__'], ['З', '~~', '~~'], ['Ссылка', '[', '](https://)'], ['Цитата', '> ', ''], ['Список', '- ', '']];
const extra = [['Заголовок', '# ', ''], ['Спойлер', '||', '||'], ['Маркер', '==', '=='], ['Код', '`', '`'], ['Верхний', '^', '^'], ['Нижний', ',,', ',,'],
  ['Номера', '1. ', ''], ['Чекбокс', '- [ ] ', ''], ['Свёрнутая цитата', '>> ', ''], ['По центру', '^^ ', ''], ['Подвал', ':: ', ''], ['Линия', '\n---\n', ''],
  ['Раскрывашка', '\n+++ Заголовок\n', '\n+++\n'], ['Блок кода', '\n```\n', '\n```\n'], ['Таблица', '\n| A | B |\n|---|---|\n| 1 | 2 |\n', ''],
  ['Формула', '\n$$', '$$\n'], ['Карта', '\nmap: 56.838, 60.597\n', ''], ['Видео', '\nvideo: https://', ''], ['Аудио', '\naudio: https://', ''], ['Якорь', '\n[[top]]\n', '']];

async function api(path: string, init: RequestInit = {}) {
  const r = await fetch('/api/' + path, { ...init, headers: { 'content-type': 'application/json', ...init.headers, 'x-key': localStorage.getItem('key') || '', 'x-init': (window as any).Telegram?.WebApp?.initData || '' } });
  const data = await r.json().catch(() => ({ error: 'Сервер не отвечает' }));
  if (!r.ok) throw new Error(data.error);
  return data;
}

// Сжимаем перед загрузкой: строка в базе D1 ограничена по размеру
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  for (let side = 1280; side > 400; side *= 0.8) {
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    const x = c.getContext('2d')!;
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.82));
    if (blob && blob.size <= 1_500_000) return blob;
  }
  throw new Error('Не получилось сжать картинку');
}

export default function App() {
  const [tab, setTab] = useState<'edit' | 'posts' | 'bot'>('edit');
  const [post, setPost] = useState<Post>(blank);
  const [posts, setPosts] = useState<Post[]>([]);
  const [bot, setBot] = useState(''), [msg, setMsg] = useState(''), [shown, setShown] = useState(''), [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const focused = useRef(''); // '' — текст поста, иначе id кнопки
  const set = (patch: Partial<Post>) => setPost((p) => ({ ...p, ...patch }));
  const setBtn = (id: string, patch: Partial<Btn>) => setPost((p) => ({ ...p, buttons: p.buttons.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
  const run = async (fn: () => Promise<void>) => { setBusy(true); setMsg(''); try { await fn(); } catch (e: any) { setMsg(e.message); } finally { setBusy(false); } };
  const load = () => run(async () => { setPosts(await api('posts')); setBot((await api('bot')).name); });
  useEffect(() => { load(); }, []);

  const format = (a: string, b: string) => {
    const el = area.current!, { selectionStart: s, selectionEnd: e } = el;
    set({ text: post.text.slice(0, s) + a + post.text.slice(s, e) + b + post.text.slice(e) });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + a.length, e + a.length); });
  };
  const pick = (code: string) => {
    if (post.buttons.some((b) => b.id === focused.current)) setPost((p) => ({ ...p, buttons: p.buttons.map((b) => (b.id === focused.current ? { ...b, text: (b.text === 'Кнопка' ? '' : b.text) + code } : b)) }));
    else {
      const el = area.current!, s = el.selectionStart, e = el.selectionEnd;
      set({ text: post.text.slice(0, s) + code + post.text.slice(e) });
      requestAnimationFrame(() => el.setSelectionRange(s + code.length, s + code.length));
    }
  };
  const upload = (file: File | undefined, done: (name: string) => void) => file && run(async () => done((await api('upload', { method: 'POST', body: await shrink(file), headers: { 'content-type': 'image/jpeg' } })).name));
  const send = (path: 'posts' | 'publish') => run(async () => {
    const saved = await api(path, { method: 'POST', body: JSON.stringify(post) });
    setPost(saved); setPosts(await api('posts'));
    setMsg(path === 'publish' ? 'Опубликовано' : 'Сохранено');
  });
  const move = (i: number, d: number) => { const b = [...post.buttons]; [b[i], b[i + d]] = [b[i + d], b[i]]; set({ buttons: b }); };
  const open = (p: Post) => { setPost(p); setShown(''); setMsg(''); setTab('edit'); };
  const click = (b: Btn) => {
    if (b.type === 'post') setMsg('Откроется экран: ' + (posts.find((p) => p.id === b.value)?.title || 'не выбран'));
    else if (b.type === 'swap') setShown(b.value || post.image);
    else if (b.type === 'next') { const s = [...new Set([post.image, ...post.buttons.filter((x) => x.type === 'swap' && x.value).map((x) => x.value)])]; setShown(s[(s.indexOf(shown || post.image) + 1) % s.length]); }
    else if (b.type === 'copy') { navigator.clipboard?.writeText(b.value); setMsg('Текст скопирован'); }
    else window.open(b.type === 'url' ? b.value : `https://t.me/${b.value.replace(/^@/, '')}`, '_blank', 'noopener');
  };
  const file = (label: string, done: (n: string) => void) => (
    <label className="file">{label}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { upload(e.target.files?.[0], done); e.target.value = ''; }} /></label>
  );
  const rows = [...new Set(post.buttons.map((b) => b.row))].sort((a, b) => a - b);

  const keys = rows.map((r) => <div className="kb" key={r}>{post.buttons.filter((b) => b.row === r).map((b) => <button key={b.id} className={post.article ? b.style : ''} onClick={() => click(b)}>{plain(b.text)}</button>)}</div>);

  return (
    <div className="app">
      <nav>
        <strong>RichPost</strong>
        {([['edit', 'Редактор'], ['posts', 'Посты'], ['bot', 'Бот']] as const).map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{n}</button>)}
      </nav>
      <main>
        {msg && <p className="msg" role="status">{msg}</p>}
        {tab === 'bot' && <section>
          <h2>Подключение</h2>
          <p>{bot ? `Бот @${bot}` : 'Нет связи с ботом'}. Токен хранится в секретах Cloudflare. Добавь бота админом канала с правами публиковать и изменять сообщения.</p>
          <input type="password" placeholder="Ключ ADMIN_KEY (для входа из браузера)" defaultValue={localStorage.getItem('key') || ''} onChange={(e) => localStorage.setItem('key', e.target.value)} />
          <button onClick={load}>Войти</button>
          <button className="primary" disabled={busy} onClick={() => run(async () => { setBot((await api('bot', { method: 'POST' })).name); setMsg('Бот подключён'); })}>Подключить бота к сайту</button>
        </section>}
        {tab === 'posts' && <section>
          <h2>Посты</h2>
          <button className="primary" onClick={() => open(blank())}>Создать пост</button>
          {posts.map((p) => <div className="line" key={p.id}>
            <button className="grow" onClick={() => open(p)}>{p.title || 'Без названия'} {p.messageId ? '(опубликован)' : '(черновик)'}</button>
            <button onClick={() => window.confirm('Удалить из приложения? В канале пост останется, но кнопки замены перестанут работать.') && run(async () => { await api('posts/' + p.id, { method: 'DELETE' }); setPosts(await api('posts')); if (p.id === post.id) setPost(blank()); })}>Удалить</button>
          </div>)}
        </section>}
        {tab === 'edit' && <div className="edit">
          <section>
            <input value={post.title} onChange={(e) => set({ title: e.target.value })} placeholder="Название для себя" />
            <input value={post.channel} onChange={(e) => set({ channel: e.target.value })} placeholder="Канал: @mychannel или -100…" />
            <select value={post.article ? '1' : ''} disabled={!!post.messageId} onChange={(e) => set({ article: !!e.target.value, under: !!e.target.value })}><option value="">Обычный пост</option><option value="1">Статья (кнопки внутри сообщения)</option></select>
            {post.article && <div className="line"><label><input type="checkbox" checked={!!post.under} onChange={(e) => set({ under: e.target.checked })} /> Кнопки под картинкой</label>
              <label><input type="checkbox" checked={!!post.center} onChange={(e) => set({ center: e.target.checked })} /> Текст по центру</label></div>}
            <div className="tools">{(post.article ? [...marks, ...extra] : marks).map(([n, a, b]) => <button key={n} onClick={() => format(a, b)}>{n}</button>)}</div>
            <textarea onFocus={() => (focused.current = '')} ref={area} rows={9} value={post.text} onChange={(e) => set({ text: e.target.value })} placeholder="Текст публикации" />
            <small>{plainLength(post.text)} / {post.article ? 32768 : post.image ? 1024 : 4096}</small>
            <div className="line">{file(post.image ? 'Заменить основную картинку' : 'Добавить картинку', (n) => { set({ image: n }); setShown(''); })}
              {post.image && <button onClick={() => { set({ image: '' }); setShown(''); }}>Убрать</button>}</div>
            {post.article && <div className="line">{file('Фото в галерею', (n) => setPost((p) => ({ ...p, gallery: [...(p.gallery || []), n] })))}
              {!!post.gallery?.length && <><select value={post.galleryType || 'collage'} onChange={(e) => set({ galleryType: e.target.value as Post['galleryType'] })}><option value="collage">Коллаж</option><option value="slideshow">Слайдшоу</option></select>
                <button onClick={() => set({ gallery: [] })}>Убрать галерею ({post.gallery.length})</button></>}</div>}
            <Emoji api={api} onPick={pick} />
            <h2>Кнопки</h2>
            {post.buttons.map((b, i) => <div className="card" key={b.id}>
              <input value={b.text} onChange={(e) => setBtn(b.id, { text: e.target.value })} placeholder="Название кнопки" onFocus={() => (focused.current = b.id)} />
              <select value={b.type} onChange={(e) => setBtn(b.id, { type: e.target.value as Btn['type'], value: '' })}>{Object.entries(types).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
              {b.type === 'swap' ? <div className="line">{b.value && <img className="thumb" src={'/uploads/' + b.value} alt="" />}{file(b.value ? 'Другая картинка' : 'Загрузить картинку', (n) => setBtn(b.id, { value: n }))}{!b.value && <small>Без картинки вернёт основную</small>}</div>
                : b.type === 'post' ? <select value={b.value} onChange={(e) => setBtn(b.id, { value: e.target.value })}><option value="">Выбери сохранённый пост</option>{posts.filter((p) => p.id !== post.id).map((p) => <option key={p.id} value={p.id}>{p.title || 'Без названия'}</option>)}</select>
                : b.type !== 'next' && <input value={b.value} onChange={(e) => setBtn(b.id, { value: e.target.value })} placeholder={b.type === 'url' ? 'https://…' : b.type === 'mention' ? '@username' : 'Что скопировать'} />}
              {post.article && <select value={b.style || ''} onChange={(e) => setBtn(b.id, { style: e.target.value as Btn['style'] })}><option value="">Обычный цвет</option><option value="primary">Синяя</option><option value="success">Зелёная</option><option value="danger">Красная</option></select>}
              <div className="line"><label>Ряд <input type="number" min={1} max={20} value={b.row} onChange={(e) => setBtn(b.id, { row: +e.target.value || 1 })} /></label>
                <button disabled={!i} onClick={() => move(i, -1)}>Выше</button><button disabled={i === post.buttons.length - 1} onClick={() => move(i, 1)}>Ниже</button>
                <button onClick={() => set({ buttons: post.buttons.filter((x) => x.id !== b.id) })}>Удалить</button></div>
            </div>)}
            <button onClick={() => set({ buttons: [...post.buttons, { id: Math.random().toString(36).slice(2, 8), text: 'Кнопка', type: 'url', value: '', row: (rows.at(-1) || 0) + 1 }] })}>Добавить кнопку</button>
          </section>
          <aside>
            <div className={post.article && post.center ? 'bubble center' : 'bubble'}>
              {post.article ? <Preview blocks={article({ ...post, image: shown || post.image }).blocks} row={(n) => keys[n]} /> : <>
                {post.image && <img src={'/uploads/' + (shown || post.image)} alt="Картинка поста" />}
                <div className="text" onClick={(e) => e.preventDefault()} dangerouslySetInnerHTML={{ __html: toHtml(post.text) || '<i>Текст появится здесь</i>' }} />
              </>}
            </div>
            {!post.article && keys}
            <div className="line"><button className="grow" disabled={busy} onClick={() => send('posts')}>Сохранить</button>
              <button className="grow primary" disabled={busy} onClick={() => send('publish')}>{post.messageId ? 'Обновить в канале' : 'Опубликовать'}</button></div>
          </aside>
        </div>}
      </main>
    </div>
  );
}
