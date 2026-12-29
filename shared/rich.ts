import type { Btn, Post } from './types.ts';
import { toHtml } from './markdown.ts';

const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const kinds: Record<string, string> = { b: 'bold', i: 'italic', u: 'underline', s: 'strikethrough', a: 'url' };

/** Наш HTML -> блоки статьи Telegram */
function textBlocks(src: string, center?: boolean) {
  const blocks: any[] = [];
  const stack: any[][] = [[]];
  const flush = () => {
    const text = stack[0].splice(0);
    if (text.some((t) => typeof t !== 'string' || t.trim())) blocks.push({ type: center ? 'pullquote' : 'paragraph', text });
  };
  for (const part of toHtml(src).split(/(<[^>]+>|\n{2,})/)) {
    const tag = part.match(/^<(\/?)(\w+)(?: href="([^"]*)")?>$/);
    if (tag?.[2] === 'blockquote') {
      if (!tag[1]) { flush(); continue; }
      blocks.push({ type: 'blockquote', blocks: [{ type: 'paragraph', text: stack[0].splice(0) }] });
    } else if (tag) {
      if (tag[1]) { stack.pop(); continue; }
      const node: any = { type: kinds[tag[2]], text: [] };
      if (tag[3]) node.url = unescape(tag[3]);
      stack.at(-1)!.push(node);
      stack.push(node.text);
    } else if (/^\n{2,}$/.test(part) && stack.length === 1) flush();
    else if (part) stack.at(-1)!.push(unescape(part));
  }
  flush();
  return blocks;
}

const button = (postId: string, b: Btn) => ({
  text: b.text,
  ...(b.style ? { style: b.style } : {}),
  ...(b.type === 'url' ? { url: b.value }
    : b.type === 'mention' ? { url: `https://t.me/${b.value.replace(/^@/, '')}` }
    : b.type === 'copy' ? { copy_text: { text: b.value } }
    : { callback_data: `${postId}:${b.id}` }),
});

export function article(p: Post) {
  const rows = [...new Set(p.buttons.map((b) => b.row))].sort((a, b) => a - b)
    .map((r) => ({ type: 'buttons', align: 'center', buttons: p.buttons.filter((b) => b.row === r).map((b) => button(p.id!, b)) }));
  const text = textBlocks(p.text, p.center);
  return {
    blocks: [
      ...(p.image ? [{ type: 'photo', photo: { type: 'photo', media: 'attach://file' } }] : []),
      ...(p.under ? [...rows, ...text] : [...text, ...rows]),
    ],
  };
}
