import test from 'node:test';
import assert from 'node:assert';
import { article, textBlocks } from './rich.ts';
test('порядок блоков статьи', () => {
  const { blocks } = article({ id: 'p', title: '', channel: '', image: 'a.jpg', under: true, text: '**a** <b>\n\n> q', buttons: [{ id: '1', text: 'x', type: 'swap', value: '', row: 1 }] });
  assert.deepEqual(blocks.map((b: any) => b.type), ['photo', 'buttons', 'paragraph', 'blockquote']);
});
test('все блоки разметки', () => {
  const src = '# h\n---\n```js\nx\n```\n+++ s\nt\n+++\n>> e\n> q\n^^ p\n:: f\n$$x$$\n[[a]]\nmap: 1, 2\nvideo: https://a/v.mp4\n|a|b|\n|-|-|\n|1|2|\n- [x] c\n1. n\n\ntext';
  assert.deepEqual(textBlocks(src).map((b) => b.type), ['heading', 'divider', 'pre', 'details', 'expandable_blockquote', 'blockquote', 'pullquote', 'footer', 'mathematical_expression', 'anchor', 'map', 'video', 'table', 'list', 'paragraph']);
});
test('премиум-эмодзи', () => {
  assert.deepEqual(textBlocks('![x](tg://emoji?id=5)')[0].text, [{ type: 'custom_emoji', custom_emoji_id: '5', alternative_text: 'x' }]);
});
test('кнопки под галереей', () => {
  const { blocks } = article({ id: 'p', title: '', channel: '', image: '', under: true, gallery: ['a.jpg'], text: 't', buttons: [{ id: '1', text: 'x', type: 'swap', value: '', row: 1 }] });
  assert.deepEqual(blocks.map((b: any) => b.type), ['collage', 'buttons', 'paragraph']);
});
