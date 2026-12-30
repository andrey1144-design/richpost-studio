import type { ReactNode } from 'react';

const tags: Record<string, any> = { bold: 'b', italic: 'i', underline: 'u', strikethrough: 's', marked: 'mark', code: 'code', superscript: 'sup', subscript: 'sub', spoiler: 'mark' };
let pictures: Record<string, string> = {};
function T({ t }: { t: any }): ReactNode {
  if (!t) return null;
  if (typeof t === 'string') return t;
  if (Array.isArray(t)) return t.map((x, i) => <T key={i} t={x} />);
  if (t.type === 'custom_emoji') return pictures[t.custom_emoji_id] ? <img className="em" src={'/uploads/tg-' + pictures[t.custom_emoji_id]} alt={t.alternative_text} /> : t.alternative_text;
  if (t.expression) return <code>{t.expression}</code>;
  const Tag = tags[t.type] || 'a';
  return <Tag className={t.type}><T t={t.text} /></Tag>;
}

/** Предпросмотр блоков статьи. row(n) рисует n-й ряд кнопок */
export default function Preview({ blocks, row, thumbs }: { blocks: any[]; row: (n: number) => ReactNode; thumbs: Record<string, string> }) {
  pictures = thumbs;
  let n = 0;
  const draw = (b: any, i: number): ReactNode => {
    const inner = () => b.blocks.map(draw);
    switch (b.type) {
      case 'photo': return b.photo.media.startsWith('attach://') ? <img key={i} src={b.photo.media.replace('attach://', '/uploads/')} alt="Картинка поста" /> : <p key={i} className="stub">Фото из Telegram</p>;
      case 'buttons': return <div key={i}>{row(n++)}</div>;
      case 'heading': return <p key={i} className={'h h' + b.size}><T t={b.text} /></p>;
      case 'divider': return <hr key={i} />;
      case 'pre': return <pre key={i}>{b.text}</pre>;
      case 'details': return <details key={i}><summary><T t={b.summary} /></summary>{inner()}</details>;
      case 'blockquote': case 'expandable_blockquote': return <blockquote key={i}>{inner()}</blockquote>;
      case 'list': return <ul key={i}>{b.items.map((x: any, k: number) => <li key={k}>{x.has_checkbox ? (x.is_checked ? '☑ ' : '☐ ') : x.value ? x.value + '. ' : '• '}<T t={x.blocks[0]?.text} /></li>)}</ul>;
      case 'table': return <table key={i}><tbody>{b.cells.map((r: any[], k: number) => <tr key={k}>{r.map((c, j) => <td key={j}><T t={c.text} /></td>)}</tr>)}</tbody></table>;
      case 'collage': case 'slideshow': return <div key={i} className={b.type}>{inner()}</div>;
      case 'map': return <p key={i} className="stub">Карта: {b.location.latitude}, {b.location.longitude}</p>;
      case 'video': case 'audio': return <p key={i} className="stub">{b.type === 'video' ? 'Видео' : 'Аудио'} по ссылке</p>;
      case 'mathematical_expression': return <pre key={i}>{b.expression}</pre>;
      case 'anchor': return null;
      default: return <p key={i} className={b.type}><T t={b.text} /></p>;
    }
  };
  return <div className="article">{blocks.map(draw)}</div>;
}
