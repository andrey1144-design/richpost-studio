import type { Btn, Post } from './types.ts';

const emoji = /!\[([^\]]+)\]\(tg:\/\/emoji\?id=(\d+)\)/;
const custom = (m: RegExpMatchArray) => ({ type: 'custom_emoji', custom_emoji_id: m[2], alternative_text: m[1] });
/** Название кнопки без кодов эмодзи */
export const plain = (s: string) => s.replace(new RegExp(emoji, 'g'), '$1');
function label(s: string): any {
  const parts = s.split(new RegExp(emoji, 'g'));
  if (parts.length === 1) return s;
  const out: any[] = [];
  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i]) out.push(parts[i]);
    if (parts[i + 2]) out.push(custom(['', parts[i + 1], parts[i + 2]]));
  }
  return out;
}

const inline: [RegExp, (m: RegExpExecArray) => any][] = [
  [emoji, custom],
  [/`([^`]+)`/, (m) => ({ type: 'code', text: m[1] })],
  [/\$([^$\n]+)\$/, (m) => ({ type: 'mathematical_expression', expression: m[1] })],
  [/\[([^\]]+)\]\(#([\w-]*)\)/, (m) => ({ type: 'anchor_link', text: rich(m[1]), anchor_name: m[2] })],
  [/\[([^\]]+)\]\(((?:https?|tg|mailto|tel):[^\s)]+)\)/, (m) => ({ type: 'url', text: rich(m[1]), url: m[2] })],
  ...([['\\*\\*', 'bold'], ['__', 'underline'], ['~~', 'strikethrough'], ['\\|\\|', 'spoiler'], ['==', 'marked'], ['\\^', 'superscript'], [',,', 'subscript'], ['\\*', 'italic']] as const)
    .map(([d, type]): [RegExp, (m: RegExpExecArray) => any] => [new RegExp(`${d}(.+?)${d}`, 's'), (m) => ({ type, text: rich(m[1]) })]),
];

export function rich(s: string): any[] {
  let best: [RegExpExecArray, (m: RegExpExecArray) => any] | undefined;
  for (const [re, make] of inline) {
    const m = re.exec(s);
    if (m && (!best || m.index < best[0].index)) best = [m, make];
  }
  if (!best) return s ? [s] : [];
  const [m, make] = best;
  return [...(m.index ? [s.slice(0, m.index)] : []), make(m), ...rich(s.slice(m.index + m[0].length))];
}

const paragraph = (s: string) => ({ type: 'paragraph', text: rich(s) });

/** Разметка статьи -> блоки Telegram */
export function textBlocks(src: string, center?: boolean): any[] {
  const lines = src.split('\n'), out: any[] = [];
  let i = 0, m: RegExpMatchArray | null;
  const take = (re: RegExp) => { const got: string[] = []; while (i < lines.length && re.test(lines[i])) got.push(lines[i++]); return got; };
  const until = (end: string) => { const got: string[] = []; for (i++; i < lines.length && lines[i].trim() !== end; i++) got.push(lines[i]); i++; return got.join('\n'); };
  const list = /^(- \[[ x]\] |- |\d+\. )/;
  const special = /^(#{1,6} |---$|```|\+\+\+|>|\^\^ |:: |\$\$|\||\[\[|(map|video|audio): )|^(- |\d+\. )/;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) i++;
    else if ((m = l.match(/^(#{1,6}) (.*)/))) { out.push({ type: 'heading', size: m[1].length, text: rich(m[2]) }); i++; }
    else if (l.trim() === '---') { out.push({ type: 'divider' }); i++; }
    else if (l.startsWith('```')) out.push({ type: 'pre', language: l.slice(3).trim() || undefined, text: until('```') });
    else if (l.startsWith('+++')) out.push({ type: 'details', summary: rich(l.slice(3).trim() || 'Подробнее'), blocks: textBlocks(until('+++'), center) });
    else if (l.startsWith('>>')) out.push({ type: 'expandable_blockquote', blocks: [paragraph(take(/^>>/).map((x) => x.replace(/^>> ?/, '')).join('\n'))] });
    else if (l.startsWith('>')) out.push({ type: 'blockquote', blocks: [paragraph(take(/^>(?!>)/).map((x) => x.replace(/^> ?/, '')).join('\n'))] });
    else if (l.startsWith('^^ ')) { out.push({ type: 'pullquote', text: rich(l.slice(3)) }); i++; }
    else if (l.startsWith(':: ')) { out.push({ type: 'footer', text: rich(l.slice(3)) }); i++; }
    else if ((m = l.match(/^\$\$(.+)\$\$$/))) { out.push({ type: 'mathematical_expression', expression: m[1] }); i++; }
    else if ((m = l.match(/^\[\[([\w-]+)\]\]$/))) { out.push({ type: 'anchor', name: m[1] }); i++; }
    else if ((m = l.match(/^map: *(-?[\d.]+), *(-?[\d.]+)/))) { out.push({ type: 'map', location: { latitude: +m[1], longitude: +m[2] }, zoom: 15, width: 600, height: 300 }); i++; }
    else if ((m = l.match(/^(video|audio): *(https?:\/\/\S+)/))) { out.push({ type: m[1], [m[1]]: { type: m[1], media: m[2] } }); i++; }
    else if (l.startsWith('|')) {
      const rows = take(/^\|/).filter((r) => !/^[|\s:-]+$/.test(r)).map((r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      out.push({ type: 'table', is_bordered: true, is_striped: true, cells: rows.map((r, n) => r.map((c) => ({ text: rich(c), is_header: n === 0 || undefined, align: 'left', valign: 'middle' }))) });
    } else if (list.test(l)) {
      out.push({ type: 'list', items: take(list).map((x) => {
        const box = x.match(/^- \[([ x])\] /), num = x.match(/^(\d+)\. /);
        return { blocks: [paragraph(x.replace(list, ''))], ...(box ? { has_checkbox: true, is_checked: box[1] === 'x' || undefined } : {}), ...(num ? { value: +num[1], type: '1' } : {}) };
      }) });
    } else {
      const got = [lines[i++]];
      while (i < lines.length && lines[i].trim() && !special.test(lines[i])) got.push(lines[i++]);
      out.push(center ? { type: 'pullquote', text: rich(got.join('\n')) } : paragraph(got.join('\n')));
    }
  }
  return out;
}

const button = (postId: string, b: Btn) => ({
  text: label(b.text),
  ...(b.style ? { style: b.style } : {}),
  ...(b.type === 'url' ? { url: b.value }
    : b.type === 'mention' ? { url: `https://t.me/${b.value.replace(/^@/, '')}` }
    : b.type === 'copy' ? { copy_text: { text: b.value } }
    : { callback_data: `${postId}:${b.id}` }),
});

const photo = (name: string) => ({ type: 'photo', photo: { type: 'photo', media: `attach://${name}` } });

export function article(p: Post) {
  const rows = [...new Set(p.buttons.map((b) => b.row))].sort((a, b) => a - b)
    .map((r) => ({ type: 'buttons', align: 'center', buttons: p.buttons.filter((b) => b.row === r).map((b) => button(p.id!, b)) }));
  // Статья, присланная боту: её блоки не трогаем, только добавляем кнопки
  if (p.blocks) {
    const at = p.under ? p.blocks.findIndex((b) => ['photo', 'video', 'animation', 'collage', 'slideshow'].includes(b.type)) + 1 : 0;
    return { blocks: at ? [...p.blocks.slice(0, at), ...rows, ...p.blocks.slice(at)] : [...p.blocks, ...rows] };
  }
  const text = textBlocks(p.text, p.center);
  const gallery = p.gallery?.length ? [{ type: p.galleryType || 'collage', blocks: p.gallery.map(photo) }] : [];
  return { blocks: [...(p.image ? [photo(p.image)] : []), ...gallery, ...(p.under ? [...rows, ...text] : [...text, ...rows])] };
}
