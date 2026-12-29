import test from 'node:test';
import assert from 'node:assert';
import { article } from './rich.ts';
test('статья: картинка, кнопки, текст', () => {
  const { blocks } = article({ id: 'p', title: '', channel: '', image: 'a.jpg', under: true, text: '**a** <b>\n\n> q', buttons: [{ id: '1', text: 'x', type: 'swap', value: '', row: 1, style: 'success' }] });
  assert.deepEqual(blocks.map((b: any) => b.type), ['photo', 'buttons', 'paragraph', 'blockquote']);
  assert.deepEqual((blocks[2] as any).text, [{ type: 'bold', text: ['a'] }, ' <b>']);
});
