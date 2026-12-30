import { useEffect, useRef, useState } from 'react';
import type { Btn, Post } from '../shared/types.ts';
import { article, plain } from '../shared/rich.ts';
import { toHtml } from '../shared/markdown.ts';
import { api, shrink } from './api.ts';
import Preview from './Preview.tsx';
import Emoji from './Emoji.tsx';
import RichInput, { type Handle } from './RichInput.tsx';

const uid = () => Math.random().toString(36).slice(2, 10);
const stored = (): string[] => { try { return JSON.parse(localStorage.getItem('channels') || '[]'); } catch { return []; } };
const blank = (): Post => ({ id: uid(), title: '', text: '', image: '', channel: stored()[0] || '', buttons: [], article: true, under: true });
const types = { swap: 'Заменить картинку', post: 'Открыть другой экран', next: 'Листать картинки', url: 'Ссылка', mention: 'Пользователь', copy: 'Копировать текст' };
const marks = [['Ж', '**', '**'], ['К', '*', '*'], ['Ч', '__', '__'], ['З', '~~', '~~'], ['Ссылка', '[', '](https://)']];
const blocks = [['Заголовок', '# ', ''], ['Цитата', '> ', ''], ['Свёрнутая цитата', '>> ', ''], ['По центру', '^^ ', ''], ['Список', '- ', ''], ['Номера', '1. ', ''], ['Чекбокс', '- [ ] ', ''],
  ['Спойлер', '||', '||'], ['Маркер', '==', '=='], ['Код', '`', '`'], ['Блок кода', '\n```\n', '\n```\n'], ['Верхний индекс', '^', '^'], ['Нижний индекс', ',,', ',,'], ['Линия', '\n---\n', ''], ['Подвал', ':: ', ''],
  ['Раскрывашка', '\n+++ Заголовок\n', '\n+++\n'], ['Таблица', '\n| A | B |\n|---|---|\n| 1 | 2 |\n', ''], ['Формула', '\n$$', '$$\n'], ['Карта', '\nmap: 56.838, 60.597\n', ''], ['Видео по ссылке', '\nvideo: https://', ''], ['Аудио по ссылке', '\naudio: https://', ''], ['Якорь', '\n[[top]]\n', '']];

export default function App() {
  const [screen, setScreen] = useState<'list' | 'edit' | 'send' | 'settings'>('list');
  const [tab, setTab] = useState<'text' | 'keys' | 'view'>('text');
  const [post, setPost] = useState<Post>(blank);
  const [posts, setPosts] = useState<Post[]>([]);
  const [query, setQuery] = useState(''), [filter, setFilter] = useState<'all' | 'draft' | 'sent'>('all');
  const [sheet, setSheet] = useState<'' | 'blocks' | 'emoji'>(''), [emojiFor, setEmojiFor] = useState('');
  const [bot, setBot] = useState(''), [msg, setMsg] = useState(''), [shown, setShown] = useState(''), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  const [channels, setChannels] = useState(stored);
  const area = useRef<Handle>(null), caret = useRef([0, 0]), dirty = useRef(false), queue = useRef<Promise<unknown>>(Promise.resolve());

  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => { if (!sheet) api('emoji').then((l: any[]) => setThumbs(Object.fromEntries(l.filter((x) => x.thumb).map((x) => [x.id, x.thumb])))).catch(() => {}); }, [sheet]);
  const change = (fn: (p: Post) => Post) => { dirty.current = true; setPost(fn); };
  const set = (patch: Partial<Post>) => change((p) => ({ ...p, ...patch }));
  const setBtn = (id: string, patch: Partial<Btn>) => change((p) => ({ ...p, buttons: p.buttons.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); setMsg(''); try { await fn(); } catch (e: any) { setMsg(e.message); } finally { setBusy(false); } };
  const refresh = async () => setPosts(await api('posts'));
  const load = () => run(async () => { await refresh(); setBot((await api('bot')).name); });
  useEffect(() => { load(); }, []);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 6000); return () => clearTimeout(t); }, [msg]);

  // Сохранения идут по очереди, чтобы старая версия не перезаписала новую
  const save = (p: Post) => { const next = queue.current.catch(() => {}).then(() => api('posts', { method: 'POST', body: JSON.stringify(p) })); queue.current = next; return next; };
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => { dirty.current = false; save(post).catch((e) => { dirty.current = true; setMsg('Не сохранилось: ' + e.message); }); }, 1200);
    return () => clearTimeout(t);
  }, [post]);

  const open = (p: Post) => { dirty.current = false; setPost(p); setShown(''); setSure(false); setTab('text'); setScreen('edit'); };
  const home = () => run(async () => {
    if (dirty.current) { await save(post); dirty.current = false; }
    await refresh(); setScreen('list');
  });

  const insert = (a: string, b = '') => {
    const [s, e] = caret.current;
    set({ text: post.text.slice(0, s) + a + post.text.slice(s, e) + b + post.text.slice(e) });
    caret.current = [s + a.length, e + a.length];
    setSheet(''); setTab('text');
    requestAnimationFrame(() => area.current?.focus(s + a.length));
  };
  const pick = (code: string) => {
    if (!emojiFor) return insert(code);
    change((p) => ({ ...p, buttons: p.buttons.map((b) => (b.id === emojiFor ? { ...b, text: b.text + code } : b)) }));
    setSheet('');
  };
  const upload = (f: File | undefined, done: (name: string) => void) => f && run(async () => done((await api('upload', { method: 'POST', body: await shrink(f), headers: { 'content-type': 'image/jpeg' } })).name));
  const file = (label: string, done: (n: string) => void) => (
    <label className="file">{label}<input type="file" accept="image/*" onChange={(e) => { upload(e.target.files?.[0], done); e.target.value = ''; }} /></label>
  );
  const publish = (path: 'publish' | 'preview') => run(async () => {
    await queue.current.catch(() => {});
    const result = await api(path, { method: 'POST', body: JSON.stringify(post) });
    dirty.current = false;
    if (path === 'publish') {
      setPost(result);
      const next = [post.channel.trim(), ...channels.filter((c) => c !== post.channel.trim())];
      setChannels(next); localStorage.setItem('channels', JSON.stringify(next));
    }
    await refresh();
    setMsg(path === 'publish' ? 'Готово, пост в канале' : 'Отправил тебе в чат с ботом');
  });

  const rows = [...new Set(post.buttons.map((b) => b.row))].sort((a, b) => a - b);
  const click = (b: Btn) => {
    if (b.type === 'swap') setShown(b.value || post.image);
    else if (b.type === 'next') { const all = [...new Set([post.image, ...post.buttons.filter((x) => x.type === 'swap' && x.value).map((x) => x.value)])]; setShown(all[(all.indexOf(shown || post.image) + 1) % all.length]); }
    else if (b.type === 'post') { const t = posts.find((p) => p.id === b.value); setMsg(t ? 'Откроется экран «' + (t.title || 'Без названия') + '»' : 'Экран не выбран'); }
    else setMsg(b.value ? types[b.type] + ': ' + b.value : 'Значение не заполнено');
  };
  const keys = rows.map((r) => <div className="kb" key={r}>{post.buttons.filter((b) => b.row === r).map((b) => <button key={b.id} className={post.article ? b.style : ''} onClick={() => click(b)}>{b.text ? label(b.text) : '…'}</button>)}</div>);
  const share = () => run(async () => {
    await save(post); dirty.current = false;
    const tg = (window as any).Telegram?.WebApp;
    try { tg.switchInlineQuery(post.id, ['users', 'bots', 'groups', 'channels']); }
    catch { setMsg(`Напиши в нужном чате: @${bot} ${post.id}`); }
  });
  const label = (s: string) => s.split(/!\[([^\]]+)\]\(tg:\/\/emoji\?id=(\d+)\)/).map((x, i, all) => i % 3 === 0 ? x : i % 3 === 1 ? (thumbs[all[i + 1]] ? <img key={i} className="em" src={'/uploads/tg-' + thumbs[all[i + 1]]} alt={x} /> : x) : null);
  const list = posts.filter((p) => (filter === 'all' || !!p.messageId === (filter === 'sent')) && (p.title + p.text).toLowerCase().includes(query.toLowerCase()));
  const top = (title: string, back: () => void, right?: React.ReactNode) => <header><button className="icon" aria-label="Назад" onClick={back}>‹</button><div className="grow">{title}</div>{right}</header>;

  return (
    <div className="screen">
      {msg && <button className="toast" role="status" onClick={() => setMsg('')}>{msg}</button>}

      {screen === 'list' && <div className="body">
        <div className="line"><h1 className="grow">Мои посты</h1><button className="icon" aria-label="Настройки" onClick={() => setScreen('settings')}>⚙</button></div>
        <button className="new" onClick={() => open(blank())}><b>＋</b>Новый пост</button>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск" />
        <div className="seg">{([['all', 'Все'], ['draft', 'Черновики'], ['sent', 'В канале']] as const).map(([k, n]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{n}</button>)}</div>
        {list.map((p) => <button className="item" key={p.id} onClick={() => open(p)}><b>{p.title || 'Без названия'}</b><span>{p.blocks ? 'Статья из Telegram' : p.text.slice(0, 60) || (p.image ? 'Фото' : 'Пусто')}</span><small>{p.messageId ? '● В канале' : '○ Черновик'}</small></button>)}
        {!list.length && <p>{busy ? 'Загружаю…' : 'Здесь пока пусто.'}</p>}
      </div>}

      {screen === 'edit' && <>
        <header>
          <button className="icon" aria-label="Назад" onClick={home}>‹</button>
          <div className="grow"><small>● {post.messageId ? 'В канале' : 'Черновик'}</small>
            <input className="title" value={post.title} onChange={(e) => set({ title: e.target.value })} placeholder="Без названия" /></div>
          <button className="primary" disabled={busy} onClick={() => setScreen('send')}>Далее</button>
        </header>
        <div className="body">
          {tab === 'text' && post.blocks && <div className="card"><b>Статья из Telegram</b><p>Текст, фото и видео меняй в чате с ботом: отредактируй своё сообщение. Здесь добавляются кнопки.</p></div>}
          {tab === 'text' && !post.blocks && <>
            {(post.image || !!post.gallery?.length) && <div className="line">
              {post.image && <button aria-label="Убрать фото" className="chip" onClick={() => { set({ image: '' }); setShown(''); }}><img className="thumb" src={'/uploads/' + post.image} alt="" />✕</button>}
              {post.article && !!post.gallery?.length && <><select value={post.galleryType || 'collage'} onChange={(e) => set({ galleryType: e.target.value as Post['galleryType'] })}><option value="collage">Коллаж</option><option value="slideshow">Слайдшоу</option></select>
                <button onClick={() => set({ gallery: [] })}>Галерея: {post.gallery.length} ✕</button></>}
            </div>}
            <RichInput ref={area} multiline className="editor" value={post.text} thumbs={thumbs} placeholder="Начни писать или добавь фото…" onChange={(text) => set({ text })} onCaret={(a, b) => (caret.current = [a, b])} />
          </>}

          {tab === 'keys' && <>
            {post.buttons.map((b) => <div className="card" key={b.id}>
              <div className="line"><RichInput className="grow" value={b.text} thumbs={thumbs} placeholder="Название кнопки" onChange={(text) => setBtn(b.id, { text })} />
                <button className="icon" aria-label="Эмодзи" onClick={() => { setEmojiFor(b.id); setSheet('emoji'); }}>☺</button></div>
              <select value={b.type} onChange={(e) => setBtn(b.id, { type: e.target.value as Btn['type'], value: '' })}>{Object.entries(types).filter(([k]) => !post.blocks || (k !== 'swap' && k !== 'next')).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
              {b.type === 'swap' && <div className="line">{b.value && <img className="thumb" src={'/uploads/' + b.value} alt="" />}{file(b.value ? 'Другая картинка' : 'Загрузить картинку', (n) => setBtn(b.id, { value: n }))}{!b.value && <small>Без картинки вернёт основную</small>}</div>}
              {b.type === 'post' && <select value={b.value} onChange={(e) => setBtn(b.id, { value: e.target.value })}><option value="">Выбери экран</option>{posts.filter((p) => p.id !== post.id).map((p) => <option key={p.id} value={p.id}>{p.title || 'Без названия'}</option>)}</select>}
              {(b.type === 'url' || b.type === 'mention' || b.type === 'copy') && <input value={b.value} onChange={(e) => setBtn(b.id, { value: e.target.value })} placeholder={b.type === 'url' ? 'https://…' : b.type === 'mention' ? '@username' : 'Что скопировать'} />}
              {post.article && <div className="line colors">{([['', 'Обычная'], ['primary', 'Синяя'], ['success', 'Зелёная'], ['danger', 'Красная']] as const).map(([k, n]) => <button key={k} className={`dot ${k} ${(b.style || '') === k ? 'sel' : ''}`} aria-label={n} title={n} onClick={() => setBtn(b.id, { style: k })} />)}</div>}
              <div className="line"><label>Ряд <input type="number" min={1} max={20} value={b.row} onChange={(e) => setBtn(b.id, { row: +e.target.value || 1 })} /></label><span className="grow" />
                <button onClick={() => set({ buttons: post.buttons.filter((x) => x.id !== b.id) })}>Удалить</button></div>
            </div>)}
            <button className="primary" onClick={() => set({ buttons: [...post.buttons, { id: uid(), text: '', type: post.blocks ? 'post' : 'swap', value: '', row: (rows.at(-1) || 0) + 1 }] })}>＋ Кнопка</button>
            {!!post.buttons.length && <small>Кнопки с одним номером ряда встают рядом.</small>}
          </>}

          {tab === 'view' && <>
            <select value={post.article ? '1' : ''} disabled={!!post.messageId || !!post.blocks} onChange={(e) => set({ article: !!e.target.value })}><option value="1">Статья (кнопки внутри)</option><option value="">Обычный пост</option></select>
            {post.article && <div className="line"><label><input type="checkbox" checked={!!post.under} onChange={(e) => set({ under: e.target.checked })} /> Кнопки под картинкой</label><label><input type="checkbox" checked={!!post.center} onChange={(e) => set({ center: e.target.checked })} /> Текст по центру</label></div>}
            <div className="bubble">
              {post.article ? <Preview thumbs={thumbs} blocks={article({ ...post, image: shown || post.image }).blocks} row={(n) => keys[n]} /> : <>
                {post.image && <img src={'/uploads/' + (shown || post.image)} alt="Картинка поста" />}
                <div className="text" onClick={(e) => e.preventDefault()} dangerouslySetInnerHTML={{ __html: toHtml(post.text) }} />
              </>}
            </div>
            {!post.article && keys}
          </>}
        </div>
        <footer>
          <div className="tools" onPointerDown={(e) => e.preventDefault()}>
            <button className={tab === 'text' ? 'on' : ''} onClick={() => setTab('text')}>Текст</button>
            {!post.blocks && <>
              {post.article && <button onClick={() => setSheet('blocks')}>＋ Блок</button>}
              {file('🖼 Фото', (n) => { set({ image: n }); setShown(''); setTab('text'); })}
              {post.article && file('▦ Галерея', (n) => { change((p) => ({ ...p, gallery: [...(p.gallery || []), n] })); setTab('text'); })}
              <button onClick={() => { setEmojiFor(''); setSheet('emoji'); }}>☺ Эмодзи</button>
            </>}
            <button className={tab === 'keys' ? 'on' : ''} onClick={() => setTab('keys')}>⊞ Кнопки {post.buttons.length || ''}</button>
            <button className={tab === 'view' ? 'on' : ''} onClick={() => setTab('view')}>◉ Вид</button>
            {!post.blocks && marks.map(([n, a, b]) => <button key={n} onClick={() => insert(a, b)}>{n}</button>)}
          </div>
          <button className="icon" aria-label="Скрыть клавиатуру" onClick={() => (document.activeElement as HTMLElement)?.blur()}>⌨</button>
        </footer>
      </>}

      {screen === 'send' && <>
        {top('Публикация', () => setScreen('edit'))}
        <div className="body">
          <div className="card"><h2>1. Канал</h2>
            <input value={post.channel} disabled={!!post.messageId} onChange={(e) => set({ channel: e.target.value })} placeholder="@mychannel" />
            {!post.messageId && !!channels.length && <div className="line">{channels.map((c) => <button key={c} className={post.channel === c ? 'on' : ''} onClick={() => set({ channel: c })}>{c}</button>)}</div>}
          </div>
          <div className="card"><h2>2. Проверка</h2><button disabled={busy} onClick={() => publish('preview')}>Прислать мне в чат с ботом</button></div>
          <div className="card"><h2>Отправить в любой чат</h2><button disabled={busy} onClick={share}>Выбрать чат</button><small>Избранное, личка, группа или канал. Отправится «через бота», и кнопки останутся рабочими.</small></div>
          <div className="card"><h2>3. Публикация</h2><button className="primary" disabled={busy} onClick={() => publish('publish')}>{busy ? 'Подожди…' : post.messageId ? 'Обновить в канале' : 'Опубликовать'}</button></div>
          <button disabled={busy} onClick={() => run(async () => { const copy = { ...post, source: undefined, id: uid(), messageId: undefined, title: (post.title || 'Без названия') + ' (копия)' }; await save(copy); await refresh(); open(copy); })}>Создать копию</button>
          <button disabled={busy} className={sure ? 'danger' : ''} onClick={() => sure ? run(async () => { dirty.current = false; await queue.current.catch(() => {}); await api('posts/' + post.id, { method: 'DELETE' }); await refresh(); setScreen('list'); }) : setSure(true)}>{sure ? 'Точно удалить? Кнопки в канале перестанут работать' : 'Удалить пост'}</button>
        </div>
      </>}

      {screen === 'settings' && <>
        {top('Настройки', () => setScreen('list'))}
        <div className="body">
          <div className="card"><h2>Бот</h2><p>{bot ? `@${bot}` : 'Нет связи с ботом'}</p>
            <button className="primary" disabled={busy} onClick={() => run(async () => { setBot((await api('bot', { method: 'POST' })).name); setMsg('Бот подключён'); })}>Подключить бота к сайту</button>
            <input type="password" placeholder="ADMIN_KEY (только для браузера)" defaultValue={localStorage.getItem('key') || ''} onChange={(e) => localStorage.setItem('key', e.target.value)} />
            <button onClick={load}>Войти</button></div>
          {!!channels.length && <div className="card"><h2>Каналы</h2>{channels.map((c) => <div className="line" key={c}><span className="grow">{c}</span><button onClick={() => { const next = channels.filter((x) => x !== c); setChannels(next); localStorage.setItem('channels', JSON.stringify(next)); }}>Убрать</button></div>)}</div>}
        </div>
      </>}

      {sheet && <div className="shade" onClick={() => setSheet('')}><div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="line"><b className="grow">{sheet === 'blocks' ? 'Добавить' : 'Эмодзи'}</b><button className="icon" aria-label="Закрыть" onClick={() => setSheet('')}>✕</button></div>
        {sheet === 'blocks' ? <div className="grid">{blocks.map(([n, a, b]) => <button key={n} onClick={() => insert(a, b)}>{n}</button>)}</div> : <Emoji api={api} onPick={pick} />}
      </div></div>}
    </div>
  );
}
