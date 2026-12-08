import { describe, expect, it } from 'vitest';
import { tokenizeJson } from '../../src/panel/utils/json-highlight';

/** 把 token 还原成原文：着色不能吞字也不能改字 */
function join(tokens: ReturnType<typeof tokenizeJson>): string {
  return tokens.map((token) => token.value).join('');
}

function typesOf(text: string): string[] {
  return tokenizeJson(text)
    .filter((token) => token.type !== 'plain')
    .map((token) => `${token.type}:${token.value}`);
}

describe('tokenizeJson', () => {
  it('无损：token 拼接后与原文完全一致，start 偏移唯一且递增', () => {
    const text = JSON.stringify({ a: 1, b: [true, null, 'x'], c: { d: -1.5e3 } }, null, 2);

    const tokens = tokenizeJson(text);

    expect(join(tokens)).toBe(text);
    const starts = tokens.map((token) => token.start);
    expect(new Set(starts).size).toBe(starts.length);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });

  it('区分 key 与 string：后跟冒号的字符串是 key', () => {
    expect(typesOf('{"a": "b"}')).toEqual([
      'punctuation:{',
      'key:"a"',
      'punctuation::',
      'string:"b"',
      'punctuation:}',
    ]);
  });

  it('数字 / 布尔 / null 各归各类', () => {
    expect(typesOf('[1, -2.5, 1e3, true, false, null]')).toEqual([
      'punctuation:[',
      'number:1',
      'punctuation:,',
      'number:-2.5',
      'punctuation:,',
      'number:1e3',
      'punctuation:,',
      'boolean:true',
      'punctuation:,',
      'boolean:false',
      'punctuation:,',
      'null:null',
      'punctuation:]',
    ]);
  });

  it('转义引号不会被误判为字符串结尾', () => {
    const text = '{"a": "he said \\"hi\\" ok"}';

    const tokens = tokenizeJson(text);

    expect(join(tokens)).toBe(text);
    expect(tokens.filter((token) => token.type === 'string')).toHaveLength(1);
  });

  it('截断载荷：能解析的前缀正常着色，残缺尾部整段 plain 且不抛错', () => {
    const text = '{"a": 1, "b": "x';

    const tokens = tokenizeJson(text);

    expect(join(tokens)).toBe(text);
    expect(tokens.some((token) => token.type === 'key' && token.value === '"a"')).toBe(true);
    expect(tokens.some((token) => token.type === 'number' && token.value === '1')).toBe(true);
    // 未闭合的字符串不能当 string：它正是截断发生的位置，标为 plain（与前导空白并成一段）
    expect(tokens.at(-1)).toMatchObject({ type: 'plain', value: ' "x' });
  });

  it('非 JSON 文本不产生 key / number / 布尔 / null', () => {
    const text = '[unserializable] boom';

    const tokens = tokenizeJson(text);

    expect(join(tokens)).toBe(text);
    expect(tokens.map((token) => token.type)).toEqual([
      'punctuation',
      'plain',
      'punctuation',
      'plain',
    ]);
  });

  it('空串得到空数组', () => {
    expect(tokenizeJson('')).toEqual([]);
  });

  it('相邻空白合并成一段 plain', () => {
    const tokens = tokenizeJson('{\n  "a": 1\n}');

    const plain = tokens.filter((token) => token.type === 'plain');
    expect(plain.map((token) => token.value)).toEqual(['\n  ', ' ', '\n']);
  });
});
