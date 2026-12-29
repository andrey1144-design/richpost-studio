const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Markdown -> Telegram HTML. Один код для предпросмотра и публикации. */
export function toHtml(src: string): string {
  const links: string[] = [];
  let s = esc(src.replace(/\u0000/g, ''))
    .replace(/!\[([^\]\n]+)\]\(tg:\/\/emoji\?id=(\d+)\)/g, (_, alt, id) => `\u0000${links.push(`<tg-emoji emoji-id="${id}">${alt}</tg-emoji>`) - 1}\u0000`).replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|tg:\/\/)[^\s)]+)\)/g,
    (_, t, u) => `\u0000${links.push(`<a href="${u}">${t}</a>`) - 1}\u0000`);
  s = s.replace(/\*\*([^\n]+?)\*\*/g, '<b>$1</b>').replace(/__([^\n]+?)__/g, '<u>$1</u>')
    .replace(/~~([^\n]+?)~~/g, '<s>$1</s>').replace(/\*([^*\n<>]+?)\*/g, '<i>$1</i>')
    .replace(/^- /gm, '• ').replace(/(^&gt; ?.*(\n|$))+/gm, (q) =>
      `<blockquote>${q.replace(/^&gt; ?/gm, '').replace(/\n$/, '')}</blockquote>${q.endsWith('\n') ? '\n' : ''}`);
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => links[+i]);
}
export const plainLength = (s: string) => toHtml(s).replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot);/g, '_').length;
