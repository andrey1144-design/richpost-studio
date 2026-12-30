const media = ['photo', 'video', 'animation', 'audio', 'voice_note', 'document'];

/** Блоки из присланной статьи -> блоки для отправки. Файлы берём по file_id */
export function toInput(blocks: any[]): any[] {
  return blocks.map((b) => {
    if (media.includes(b.type)) {
      const raw = b[b.type], file = Array.isArray(raw) ? raw.at(-1) : raw;
      if (!file?.file_id) throw new Error(`Не получилось прочитать блок ${b.type}`);
      return { type: b.type, [b.type]: { type: b.type, media: file.file_id, ...(b.has_spoiler ? { has_spoiler: true } : {}) }, ...(b.caption ? { caption: b.caption } : {}) };
    }
    if (b.type === 'list') return { ...b, items: b.items.map(({ label, blocks: inner, ...rest }: any) => ({ ...rest, blocks: toInput(inner) })) };
    return b.blocks ? { ...b, blocks: toInput(b.blocks) } : b;
  });
}

/** Первые слова статьи для названия */
export function firstWords(x: any): string {
  const read = (v: any): string => typeof v === 'string' ? v : Array.isArray(v) ? v.map(read).join('') : v ? read(v.text ?? v.summary ?? v.blocks ?? '') : '';
  for (const b of x) { const t = read(b).trim(); if (t) return t.slice(0, 40); }
  return 'Статья из Telegram';
}
