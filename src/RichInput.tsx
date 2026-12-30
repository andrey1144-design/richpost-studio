import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';

const emoji = /!\[([^\]]+)\]\(tg:\/\/emoji\?id=(\d+)\)/g;
/** DOM поля -> текст с кодами эмодзи */
function read(node: Node): string {
  if (node.nodeType === 3) return node.textContent || '';
  const el = node as HTMLElement;
  if (el.dataset?.code) return el.dataset.code;
  if (el.nodeName === 'BR') return el.dataset.skip ? '' : '\n';
  return (el.nodeName === 'DIV' && el.previousSibling ? '\n' : '') + [...node.childNodes].map(read).join('');
}
export type Handle = { focus: (pos: number) => void };
type Props = { value: string; thumbs: Record<string, string>; placeholder: string; className: string; multiline?: boolean; onChange: (v: string) => void; onCaret?: (s: number, e: number) => void };

export default forwardRef<Handle, Props>(function RichInput({ value, thumbs, placeholder, className, multiline, onChange, onCaret }, ref) {
  const box = useRef<HTMLDivElement>(null), pending = useRef<number | null>(null), sel = useRef([value.length, value.length]), drawn = useRef(thumbs);

  const place = (pos: number) => {
    const el = box.current!, range = document.createRange();
    let left = pos, done = false;
    for (const n of el.childNodes) {
      const len = read(n).length;
      if (n.nodeType === 3 && left <= len) { range.setStart(n, left); done = true; break; }
      if (left <= 0) { range.setStartBefore(n); done = true; break; }
      left -= len;
    }
    if (!done) { range.selectNodeContents(el); range.collapse(false); }
    el.focus(); getSelection()!.removeAllRanges(); getSelection()!.addRange(range);
    sel.current = [pos, pos]; onCaret?.(pos, pos);
  };
  useImperativeHandle(ref, () => ({ focus: (pos) => { pending.current = pos; requestAnimationFrame(() => place(pos)); } }));

  useLayoutEffect(() => {
    const el = box.current!;
    if (read(el) !== value || drawn.current !== thumbs) {
      drawn.current = thumbs;
      el.textContent = '';
      const parts = value.split(emoji);
      for (let i = 0; i < parts.length; i += 3) {
        if (parts[i]) el.append(parts[i]);
        const [alt, id] = [parts[i + 1], parts[i + 2]];
        if (!id) continue;
        const node = document.createElement(thumbs[id] ? 'img' : 'span');
        if (node instanceof HTMLImageElement) { node.src = '/uploads/tg-' + thumbs[id]; node.alt = alt; } else { node.textContent = alt; node.contentEditable = 'false'; }
        node.className = 'em'; node.dataset.code = `![${alt}](tg://emoji?id=${id})`;
        el.append(node);
      }
      if (value.endsWith('\n')) { const br = document.createElement('br'); br.dataset.skip = '1'; el.append(br); }
    }
    if (pending.current !== null) { place(pending.current); pending.current = null; }
  }, [value, thumbs]);

  const caret = () => {
    const s = getSelection(), el = box.current!;
    if (!s?.rangeCount || !el.contains(s.anchorNode)) return;
    const r = s.getRangeAt(0);
    const at = (node: Node, offset: number) => { const x = document.createRange(); x.setStart(el, 0); x.setEnd(node, offset); return [...x.cloneContents().childNodes].map(read).join('').length; };
    sel.current = [at(r.startContainer, r.startOffset), at(r.endContainer, r.endOffset)];
    onCaret?.(sel.current[0], sel.current[1]);
  };
  const type = (text: string) => {
    caret();
    const [s, e] = sel.current;
    pending.current = s + text.length;
    onChange(value.slice(0, s) + text + value.slice(e));
  };

  return <div ref={box} className={'rich ' + className} contentEditable role="textbox" aria-multiline={multiline} aria-label={placeholder} data-placeholder={placeholder} data-empty={!value}
    onInput={() => { caret(); onChange(read(box.current!)); }} onKeyUp={caret} onPointerUp={caret} onBlur={caret}
    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (multiline) type('\n'); } }}
    onPaste={(e) => { e.preventDefault(); const t = e.clipboardData.getData('text/plain'); type(multiline ? t : t.replace(/\n/g, ' ')); }} />;
});
