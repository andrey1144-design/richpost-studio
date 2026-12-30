import test from 'node:test';
import assert from 'node:assert';
import { toInput, firstWords } from './incoming.ts';
import { article } from './rich.ts';
const got = [{ type: 'video', video: { file_id: 'V' } }, { type: 'blockquote', blocks: [{ type: 'paragraph', text: ['С ', { type: 'bold', text: 'НГ' }] }] }, { type: 'photo', photo: [{ file_id: 'small' }, { file_id: 'big' }] }];
test('присланная статья', () => {
  const blocks = toInput(got);
  assert.equal(blocks[0].video.media, 'V');
  assert.equal(blocks[2].photo.media, 'big');
  assert.equal(firstWords(got), 'С НГ');
  const out = article({ id: 'p', title: '', text: '', image: '', channel: '', blocks, under: true, buttons: [{ id: '1', text: 'x', type: 'post', value: 'q', row: 1 }] }).blocks;
  assert.deepEqual(out.map((b: any) => b.type), ['video', 'buttons', 'blockquote', 'photo']);
});
