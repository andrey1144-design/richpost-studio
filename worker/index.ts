import { createHmac } from 'node:crypto';
import type { Btn, Post } from '../shared/types.ts';
import { toHtml, plainLength } from '../shared/markdown.ts';
import { article } from '../shared/rich.ts';
import { toInput, firstWords } from '../shared/incoming.ts';

type Env = { DB: any; ASSETS: { fetch(r: Request): Promise<Response> }; BOT_TOKEN?: string; OWNER_ID?: string; ADMIN_KEY?: string };
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();
const hookSecret = (env: Env) => hmac(env.BOT_TOKEN!, 'webhook').toString('hex');

async function tg(env: Env, method: string, body: Record<string, unknown>) {
  if (!env.BOT_TOKEN) throw new Error('Добавь BOT_TOKEN в секреты Cloudflare');
  const form = new FormData();
  for (const [k, v] of Object.entries(body)) if (v !== undefined) form.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  // Каждое attach://имя: берём готовый file_id или прикладываем файл из базы
  const uploaded: string[] = [], names: string[] = [];
  for (const [k, v] of [...form.entries()]) {
    let value = String(v);
    for (const [ref, name] of [...value.matchAll(/attach:\/\/([\w.-]+)/g)]) {
      names.push(name);
      const cached = await env.DB.prepare('SELECT file_id FROM files WHERE name=?').bind(name).first();
      if (cached) { value = value.replace(ref, cached.file_id); continue; }
      const row = await env.DB.prepare('SELECT type, data FROM images WHERE name=?').bind(name).first();
      if (!row) throw new Error('Картинка не найдена, загрузи заново');
      form.set(name, new Blob([new Uint8Array(row.data)], { type: row.type }), name);
      uploaded.push(name);
    }
    form.set(k, value);
  }
  const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, { method: 'POST', body: [...form.keys()].length ? form : undefined });
  const raw = await res.text();
  let r: any;
  try { r = JSON.parse(raw); } catch {
    const t = env.BOT_TOKEN;
    const shape = /^\d+:[\w-]{30,}$/.test(t) ? 'похож на настоящий' : 'НЕ похож на токен';
    throw new Error(`Диагностика v3: ${method}, код ${res.status}, ответ «${raw.slice(0, 120)}», длина токена ${t.length}, формат ${shape}`);
  }
  if (!r.ok) throw new Error(r.description);
  // Запоминаем file_id новых картинок (порядок фото в ответе тот же, что в запросе)
  const photos: any[][] = r.result?.photo ? [r.result.photo] : [];
  const walk = (x: any) => { if (x?.type === 'photo' && Array.isArray(x.photo)) photos.push(x.photo); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  walk(r.result?.rich_message?.blocks);
  for (const [n, name] of names.entries()) {
    if (uploaded.includes(name) && photos[n]?.length) await env.DB.prepare('INSERT OR REPLACE INTO files VALUES(?,?)').bind(name, photos[n].at(-1).file_id).run();
  }
  return r.result;
}

function keyboard(id: string, buttons: Btn[]) {
  const rows: Record<number, object[]> = {};
  for (const b of buttons) {
    // Под сообщением премиум-эмодзи идёт значком слева от названия
    const icon = b.text.match(/!\[([^\]]+)\]\(tg:\/\/emoji\?id=(\d+)\)/);
    const label = icon ? { text: b.text.replace(icon[0], '').trim() || icon[1], icon_custom_emoji_id: icon[2] } : { text: b.text };
    const action = b.type === 'url' ? { url: b.value }
      : b.type === 'mention' ? { url: `https://t.me/${b.value.replace(/^@/, '')}` }
      : b.type === 'copy' ? { copy_text: { text: b.value } }
      : { callback_data: `${id}:${b.id}` };
    (rows[b.row] ||= []).push({ ...label, ...action });
  }
  return { inline_keyboard: Object.keys(rows).sort((a, b) => +a - +b).map((k) => rows[+k]) };
}

function validate(p: Post) {
  const max = p.article ? 32768 : p.image ? 1024 : 4096;
  if (p.article && [...new Set(p.buttons.map((b) => b.row))].some((r) => p.buttons.filter((b) => b.row === r).length > 8)) throw new Error('В статье максимум 8 кнопок в ряду');
  if (!p.channel.trim()) throw new Error('Укажи канал');
  if (!p.image && !p.text.trim() && !p.blocks && !(p.article && p.gallery?.length)) throw new Error('Пост пустой');
  if (plainLength(p.text) > max) throw new Error(`Текст длиннее ${max} символов`);
  for (const b of p.buttons) {
    if (!b.text.trim()) throw new Error('У кнопки нет названия');
    if (b.type !== 'next' && b.type !== 'swap' && !b.value.trim()) throw new Error(`Кнопка «${b.text}»: заполни значение`);
    if (b.type === 'copy' && b.value.length > 256) throw new Error('Копируемый текст: максимум 256 символов');
    if ((b.type === 'swap' || b.type === 'next') && !p.image) throw new Error('Для замены нужна основная картинка');
    if (b.type === 'next' && !p.buttons.some((x) => x.type === 'swap' && x.value)) throw new Error('Для листания добавь кнопку замены с картинкой');
  }
}

const media = (p: Post) => ({ type: 'photo', media: `attach://${p.image}`, caption: toHtml(p.text), parse_mode: 'HTML' });

async function save(env: Env, p: Post) {
  p.id ||= crypto.randomUUID().slice(0, 12);
  const old = await env.DB.prepare('SELECT draft FROM posts WHERE id=?').bind(p.id).first();
  const before: Post | null = old ? JSON.parse(old.draft) : null;
  p.messageId = before?.messageId;
  // Текст статьи из бота меняется только в чате: не даём мини-аппу затереть свежую версию
  if (before?.source) Object.assign(p, { blocks: before.blocks, source: before.source, article: true });
  await env.DB.prepare('INSERT INTO posts(id,draft) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET draft=excluded.draft').bind(p.id, JSON.stringify(p)).run();
  return p;
}

// Изменить уже отправленное сообщение: статья или обычный пост
function update(env: Env, p: Post, chat_id: string | number, message_id: number, image: string) {
  const at = { chat_id, message_id };
  if (p.article) return tg(env, 'editMessageText', { ...at, rich_message: article({ ...p, image }) });
  const base = { ...at, reply_markup: keyboard(p.id!, p.buttons) };
  if (image) return tg(env, 'editMessageMedia', { ...base, media: media({ ...p, image }) });
  return tg(env, 'editMessageText', { ...base, text: toHtml(p.text), parse_mode: 'HTML' });
}

function send(env: Env, p: Post, chat_id: string | number, ephemeral_message_parameters?: object) {
  if (p.article) return tg(env, 'sendRichMessage', { chat_id, ephemeral_message_parameters, rich_message: article(p) });
  const base = { chat_id, ephemeral_message_parameters, parse_mode: 'HTML', reply_markup: keyboard(p.id!, p.buttons) };
  return p.image ? tg(env, 'sendPhoto', { ...base, caption: toHtml(p.text), photo: `attach://${p.image}` })
    : tg(env, 'sendMessage', { ...base, text: toHtml(p.text) });
}

async function screen(env: Env, id: string): Promise<Post | null> {
  const row = await env.DB.prepare('SELECT COALESCE(live, draft) AS j FROM posts WHERE id=?').bind(id).first();
  return row ? JSON.parse(row.j) : null;
}

// Заранее отдаём Telegram картинки всех экранов цепочки, чтобы при нажатии не грузить файл
async function preload(env: Env, root: Post) {
  if (!env.OWNER_ID) return;
  const queue = [root], seen = new Set([root.id]), pictures = new Set<string>();
  for (const p of queue) {
    for (const x of [p.image, ...(p.gallery || [])]) if (x) pictures.add(x);
    for (const b of p.buttons) {
      if (b.type === 'swap' && b.value) pictures.add(b.value);
      if (b.type === 'post' && !seen.has(b.value)) {
        seen.add(b.value);
        const next = await screen(env, b.value);
        if (next) queue.push(next);
      }
    }
  }
  for (const picture of pictures) {
    try {
      if (await env.DB.prepare('SELECT 1 FROM files WHERE name=?').bind(picture).first()) continue;
      const m = await tg(env, 'sendPhoto', { chat_id: env.OWNER_ID, photo: `attach://${picture}`, disable_notification: true });
      await tg(env, 'deleteMessage', { chat_id: env.OWNER_ID, message_id: m.message_id });
    } catch (e: any) { console.error('Предзагрузка:', e.message); }
  }
}

async function publish(env: Env, p: Post) {
  validate(p);
  const row = await env.DB.prepare('SELECT live FROM posts WHERE id=?').bind(p.id).first();
  const old: Post | null = row?.live ? JSON.parse(row.live) : null;
  const reply_markup = keyboard(p.id!, p.buttons);
  let messageId = old?.messageId;
  if (old) {
    if (old.channel !== p.channel) throw new Error('У опубликованного поста нельзя сменить канал');
    if (!!old.image !== !!p.image) throw new Error('Нельзя превратить текстовый пост в пост с картинкой и наоборот');
    if (!!old.article !== !!p.article) throw new Error('Нельзя превратить обычный пост в статью и наоборот');
    try { await update(env, p, p.channel, messageId!, p.image); }
    catch (e: any) { if (!e.message.includes('not modified')) throw e; }
  } else {
    messageId = (await send(env, p, p.channel)).message_id;
  }
  await preload(env, p);
  const saved = { ...p, messageId };
  await env.DB.prepare('UPDATE posts SET draft=?, live=? WHERE id=?').bind(JSON.stringify(saved), JSON.stringify({ ...saved, current: p.image }), p.id).run();
  return saved;
}

// Статья, которую владелец прислал или отредактировал в чате с ботом
async function onArticle(env: Env, m: any, edited: boolean) {
  const reply = (text: string) => tg(env, 'sendMessage', { chat_id: m.chat.id, text });
  try {
    const source = `${m.chat.id}:${m.message_id}`;
    const blocks = toInput(m.rich_message.blocks);
    const row = await env.DB.prepare("SELECT id, draft, live FROM posts WHERE json_extract(draft, '$.source')=?").bind(source).first();
    if (row) {
      const change = (j: string | null) => j && JSON.stringify({ ...JSON.parse(j), blocks });
      await env.DB.prepare('UPDATE posts SET draft=?, live=? WHERE id=?').bind(change(row.draft), change(row.live), row.id).run();
      await reply('Обновил. Личные копии покажут новую версию при следующем нажатии. Если это пост в канале, нажми в студии «Обновить в канале».');
    } else if (!edited) {
      const p: Post = { title: firstWords(m.rich_message.blocks), text: '', image: '', channel: '', buttons: [], article: true, blocks, source };
      await send(env, p, m.chat.id); // сразу показываем, как бот повторил статью
      await save(env, p);
      await reply(`Сохранил «${p.title}». Выше копия от бота: сравни с оригиналом. Дальше открой студию.`);
    }
  } catch (e: any) {
    console.error('Статья:', e.message);
    await reply(`Не получилось принять статью: ${e.message}`);
  }
}

async function onStart(env: Env, m: any) {
  const found = (m.entities || []).filter((e: any) => e.type === 'custom_emoji');
  if (m.chat.type === 'private' && found.length && String(m.from.id) === env.OWNER_ID) {
    const codes = found.map((e: any) => `<code>![${m.text.slice(e.offset, e.offset + e.length)}](tg://emoji?id=${e.custom_emoji_id})</code>`);
    await tg(env, 'sendMessage', { chat_id: m.chat.id, parse_mode: 'HTML', text: `Нажми на код, чтобы скопировать:\n\n${codes.join('\n\n')}` });
    return;
  }
  if (m.chat.type !== 'private' || !m.text?.startsWith('/start')) return;
  const p = await screen(env, m.text.split(' ')[1] || '');
  if (p) await send(env, p, m.chat.id);
  else await tg(env, 'sendMessage', { chat_id: m.chat.id, text: 'Открой пост по кнопке в канале.' });
}

// Изменить личную копию, которую видит только один человек
function updateOwn(env: Env, p: Post, at: object, image: string) {
  if (p.article) return tg(env, 'editEphemeralMessageText', { ...at, rich_message: article({ ...p, image }) });
  const base = { ...at, reply_markup: keyboard(p.id!, p.buttons) };
  if (image) return tg(env, 'editEphemeralMessageMedia', { ...base, media: media({ ...p, image }) });
  return tg(env, 'editEphemeralMessageText', { ...base, text: toHtml(p.text), parse_mode: 'HTML' });
}

// Отправка поста в любой чат через @бота
async function onInline(env: Env, q: any) {
  const results: object[] = [];
  if (String(q.from.id) === env.OWNER_ID) {
    const { results: rows } = await env.DB.prepare("SELECT COALESCE(live, draft) AS j FROM posts WHERE id=?1 OR ?1='' OR instr(draft, ?1) ORDER BY rowid DESC LIMIT 5").bind(q.query.trim()).all();
    for (const row of rows) {
      const p: Post = JSON.parse(row.j);
      await preload(env, p); // в inline можно только уже загруженные в Telegram картинки
      const base = { id: p.id, title: p.title || 'Без названия', description: p.text.slice(0, 80) };
      if (p.article) {
        let json = JSON.stringify(article(p));
        for (const [ref, name] of [...json.matchAll(/attach:\/\/([\w.-]+)/g)]) {
          const f = await env.DB.prepare('SELECT file_id FROM files WHERE name=?').bind(name).first();
          if (f) json = json.replace(ref, f.file_id);
        }
        if (!json.includes('attach://')) results.push({ ...base, type: 'article', input_message_content: { rich_message: JSON.parse(json) } });
      } else if (p.image) {
        const f = await env.DB.prepare('SELECT file_id FROM files WHERE name=?').bind(p.image).first();
        if (f) results.push({ ...base, type: 'photo', photo_file_id: f.file_id, caption: toHtml(p.text), parse_mode: 'HTML', reply_markup: keyboard(p.id!, p.buttons) });
      } else results.push({ ...base, type: 'article', input_message_content: { message_text: toHtml(p.text), parse_mode: 'HTML' }, reply_markup: keyboard(p.id!, p.buttons) });
    }
  }
  await tg(env, 'answerInlineQuery', { inline_query_id: q.id, results, cache_time: 0, is_personal: true });
}

async function onCallback(env: Env, q: any) {
  const answer = (text?: string) => tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text });
  const [id, btnId] = String(q.data).split(':');
  const p = await screen(env, id);
  const b = p?.buttons.find((x) => x.id === btnId);
  if (!p || !b || !(q.message || q.inline_message_id)) return answer('Кнопка устарела');
  const chat = q.message?.chat.id, own: number | undefined = q.message?.ephemeral_message_id;
  const key = (n: number | string) => `${chat}:${q.from.id}:${n}`;
  try {
    const ref = own || q.inline_message_id;
    const state = ref ? await env.DB.prepare('SELECT current FROM states WHERE k=?').bind(key(ref)).first() : null;
    const current: string = state?.current || p.image;
    let shown = p, image = p.image;
    if (b.type === 'post') {
      const target = await screen(env, b.value);
      if (!target) return answer('Экран удалён');
      shown = { ...target, article: p.article };
      image = target.image;
    } else {
      const all = [...new Set([p.image, ...p.buttons.filter((x) => x.type === 'swap' && x.value).map((x) => x.value)])];
      image = b.type === 'next' ? all[(all.indexOf(current) + 1) % all.length] : b.value || p.image;
      if (image === current) return answer();
    }
    let target = own;
    if (own) await updateOwn(env, shown, { chat_id: chat, receiver_user_id: q.from.id, ephemeral_message_id: own }, image);
    // Первое нажатие: личная копия встаёт на место поста, сам пост не меняется
    else try {
      target = (await send(env, { ...shown, image }, chat, { callback_query_id: q.id, replace_callback_query_message: true })).ephemeral_message_id;
    } catch (e: any) {
      if (!q.inline_message_id) throw e;
      // Там, где личная копия недоступна, меняем сам отправленный пост (видят все)
      console.error('Личная копия:', e.message);
      const at = { inline_message_id: q.inline_message_id }, next = { ...shown, image };
      if (next.article) await preload(env, next), await tg(env, 'editMessageText', { ...at, rich_message: article(next) });
      else if (image) await preload(env, next), await tg(env, 'editMessageMedia', { ...at, media: media(next), reply_markup: keyboard(next.id!, next.buttons) });
      else await tg(env, 'editMessageText', { ...at, text: toHtml(next.text), parse_mode: 'HTML', reply_markup: keyboard(next.id!, next.buttons) });
      await env.DB.prepare('INSERT OR REPLACE INTO states VALUES(?,?)').bind(key(q.inline_message_id), image).run();
    }
    if (target) await env.DB.prepare('INSERT OR REPLACE INTO states VALUES(?,?)').bind(key(target), image).run();
    await answer();
  } catch (e: any) {
    console.error('Нажатие кнопки:', e.message);
    await answer(`Ошибка: ${e.message}`.slice(0, 190));
  }
}

function allowed(env: Env, req: Request) {
  if (env.ADMIN_KEY && req.headers.get('x-key') === env.ADMIN_KEY) return true;
  const q = new URLSearchParams(req.headers.get('x-init') || ''), hash = q.get('hash');
  if (!hash || !env.BOT_TOKEN || !env.OWNER_ID) return false;
  q.delete('hash');
  const check = [...q].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  return hmac(hmac('WebAppData', env.BOT_TOKEN), check).toString('hex') === hash
    && Date.now() / 1000 - Number(q.get('auth_date')) < 86400
    && String(JSON.parse(q.get('user') || '{}').id) === env.OWNER_ID;
}

let ready = false;
async function init(env: Env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY, draft TEXT, live TEXT)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS images(name TEXT PRIMARY KEY, type TEXT, data BLOB)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS emojis(id TEXT PRIMARY KEY, pack TEXT, alt TEXT, thumb TEXT)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS states(k TEXT PRIMARY KEY, current TEXT)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS files(name TEXT PRIMARY KEY, file_id TEXT)'),
  ]);
  ready = true;
}

async function handle(req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
  const url = new URL(req.url), path = url.pathname, json = (x: unknown) => Response.json(x);
  if (!/^\/(api|uploads)\/|^\/telegram$/.test(path)) return env.ASSETS.fetch(req);
  await init(env);
  if (path === '/telegram') {
    if (!env.BOT_TOKEN || req.headers.get('x-telegram-bot-api-secret-token') !== hookSecret(env)) return new Response('', { status: 403 });
    const u: any = await req.json();
    const m = u.message || u.edited_message;
    if (m?.rich_message && m.chat.type === 'private' && String(m.from?.id) === env.OWNER_ID) ctx.waitUntil(onArticle(env, m, !!u.edited_message).catch((e) => console.error(e.message)));
    else if (u.message) ctx.waitUntil(onStart(env, u.message).catch((e) => console.error(e.message)));
    if (u.inline_query) ctx.waitUntil(onInline(env, u.inline_query).catch((e) => console.error(e.message)));
    if (u.callback_query) ctx.waitUntil(onCallback(env, u.callback_query).catch((e) => console.error(e.message)));
    return json({});
  }
  // Миниатюры эмодзи: берём у Telegram один раз и храним в базе
  if (path.startsWith('/uploads/tg-')) {
    const thumb = path.slice(12), name = `tg-${thumb}`;
    let row = await env.DB.prepare('SELECT type, data FROM images WHERE name=?').bind(name).first();
    if (!row) {
      if (!(await env.DB.prepare('SELECT 1 FROM emojis WHERE thumb=?').bind(thumb).first())) return new Response('', { status: 404 });
      const file = await tg(env, 'getFile', { file_id: thumb });
      const got = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${file.file_path}`);
      if (!got.ok) return new Response('', { status: 404 });
      row = { type: file.file_path.endsWith('.jpg') ? 'image/jpeg' : 'image/webp', data: await got.arrayBuffer() };
      await env.DB.prepare('INSERT OR REPLACE INTO images VALUES(?,?,?)').bind(name, row.type, row.data).run();
    }
    return new Response(new Uint8Array(row.data), { headers: { 'content-type': row.type, 'cache-control': 'public, max-age=604800' } });
  }
  if (path.startsWith('/uploads/')) {
    const row = await env.DB.prepare('SELECT type, data FROM images WHERE name=?').bind(path.slice(9)).first();
    return row ? new Response(new Uint8Array(row.data), { headers: { 'content-type': row.type } }) : new Response('', { status: 404 });
  }
  if (!allowed(env, req)) return Response.json({ error: 'Нет доступа: открой из Telegram или введи ключ' }, { status: 401 });
  if (path === '/api/bot') {
    const me = await tg(env, 'getMe', {});
    if (req.method === 'POST') {
      await tg(env, 'setWebhook', { url: `${url.origin}/telegram`, secret_token: hookSecret(env), allowed_updates: ['callback_query', 'message', 'edited_message', 'inline_query'] });
      await tg(env, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Студия', web_app: { url: url.origin } } });
    }
    return json({ name: me.username });
  }
  if (path === '/api/emoji' && req.method === 'GET') return json((await env.DB.prepare('SELECT * FROM emojis ORDER BY rowid').all()).results);
  if (path === '/api/emoji') {
    const { link } = (await req.json()) as { link: string };
    const pack = String(link).trim().replace(/^.*addemoji\//, '').split(/[?/#]/)[0];
    if (!/^\w+$/.test(pack)) throw new Error('Нужна ссылка вида t.me/addemoji/название');
    const set = await tg(env, 'getStickerSet', { name: pack });
    if (set.sticker_type !== 'custom_emoji') throw new Error('Это набор стикеров, а нужен набор эмодзи');
    const rows = set.stickers.map((s: any) => ({ id: s.custom_emoji_id, alt: s.emoji || '⭐', thumb: s.thumbnail?.file_id || '' }));
    // Одним запросом: у бесплатного D1 лимит запросов на вызов
    await env.DB.prepare("INSERT OR REPLACE INTO emojis SELECT json_extract(value,'$.id'), ?1, json_extract(value,'$.alt'), json_extract(value,'$.thumb') FROM json_each(?2)").bind(pack, JSON.stringify(rows)).run();
    return json({ pack });
  }
  if (path.startsWith('/api/emoji/') && req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM emojis WHERE pack=?').bind(path.slice(11)).run();
    return json({});
  }
  if (path === '/api/upload') {
    const type = req.headers.get('content-type') || '';
    const data = await req.arrayBuffer();
    if (type !== 'image/jpeg' || data.byteLength > 1_600_000) throw new Error('Картинка слишком большая или не JPG');
    const name = `${crypto.randomUUID()}.jpg`;
    await env.DB.prepare('INSERT INTO images VALUES(?,?,?)').bind(name, type, data).run();
    return json({ name });
  }
  if (path === '/api/posts' && req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT draft FROM posts ORDER BY rowid DESC').all();
    return json(results.map((r: any) => JSON.parse(r.draft)));
  }
  if (path === '/api/posts') return json(await save(env, await req.json()));
  if (path === '/api/preview') {
    const p = await save(env, await req.json());
    if (!env.OWNER_ID) throw new Error('Добавь секрет OWNER_ID в Cloudflare');
    validate({ ...p, channel: env.OWNER_ID });
    await send(env, p, env.OWNER_ID);
    return json(p);
  }
  if (path === '/api/publish') return json(await publish(env, await save(env, await req.json())));
  if (path.startsWith('/api/posts/') && req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM posts WHERE id=?').bind(path.slice(11)).run();
    return json({});
  }
  return new Response('', { status: 404 });
}

export default {
  fetch: (req: Request, env: Env, ctx: any) => {
    // Секреты часто вставляют с пробелом или переносом строки в конце
    for (const k of ['BOT_TOKEN', 'OWNER_ID', 'ADMIN_KEY'] as const) if (env[k]) env = { ...env, [k]: env[k]!.trim() };
    return handle(req, env, ctx).catch((e: Error) => {
      const path = new URL(req.url).pathname;
      console.error(path, e.stack);
      return Response.json({ error: `${e.message} [${path}]` }, { status: 400 });
    });
  },
};
