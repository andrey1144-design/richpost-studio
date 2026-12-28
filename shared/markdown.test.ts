import test from 'node:test';
import assert from 'node:assert';
import { toHtml } from './markdown.ts';
test('форматирование', () => assert.equal(toHtml('**a** *b* __c__ ~~d~~'), '<b>a</b> <i>b</i> <u>c</u> <s>d</s>'));
test('ссылка с подчёркиваниями и экранирование', () => assert.equal(toHtml('<x> [t](https://a.ru/__b__)'), '&lt;x&gt; <a href="https://a.ru/__b__">t</a>'));
test('цитата и список', () => assert.equal(toHtml('> q\n- i'), '<blockquote>q</blockquote>\n• i'));
