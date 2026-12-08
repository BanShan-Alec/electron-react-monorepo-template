/** JSON 着色 token 类型：面板只需要区分这几类，够用即可 */
export type JsonTokenType =
  | 'key'
  | 'string'
  | 'number'
  | 'boolean'
  | 'null'
  | 'punctuation'
  | 'plain';

export interface JsonToken {
  type: JsonTokenType;
  value: string;
  /** token 在原文中的起始偏移：稳定且唯一，直接当 React key 用 */
  start: number;
}

const WHITESPACE = /\s/;
const STRING = /^"(?:[^"\\]|\\.)*"/;
const NUMBER = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/;
const LITERAL = /^(?:true|false|null)/;
const PUNCTUATION = new Set(['{', '}', '[', ']', ':', ',']);

function isBoundary(char: string): boolean {
  return (
    WHITESPACE.test(char) ||
    PUNCTUATION.has(char) ||
    char === '"' ||
    char === '-' ||
    /\d/.test(char) ||
    /[tfn]/.test(char)
  );
}

function push(tokens: JsonToken[], type: JsonTokenType, value: string, start: number): void {
  const previous = tokens.at(-1);
  // 相邻的空白 / 未识别片段并成一段，减少 span 数量
  if (
    previous &&
    previous.type === 'plain' &&
    type === 'plain' &&
    previous.start + previous.value.length === start
  ) {
    previous.value += value;
    return;
  }
  tokens.push({ type, value, start });
}

/**
 * 把（已格式化的）JSON 文本切成着色 token。
 *
 * 不做完整解析：截断载荷与非 JSON 文本也必须能着色到出错位置为止，剩余部分整段作为 plain，
 * 这样「已截断」的大载荷依然可读。字符串后紧跟 `:` 时判为 key。
 */
export function tokenizeJson(text: string): JsonToken[] {
  const tokens: JsonToken[] = [];
  let index = 0;

  while (index < text.length) {
    const rest = text.slice(index);
    const char = text[index] as string;

    if (WHITESPACE.test(char)) {
      let end = index + 1;
      while (end < text.length && WHITESPACE.test(text[end] as string)) end += 1;
      push(tokens, 'plain', text.slice(index, end), index);
      index = end;
      continue;
    }

    const stringMatch = STRING.exec(rest);
    if (stringMatch) {
      const value = stringMatch[0];
      const after = index + value.length;
      let probe = after;
      while (probe < text.length && WHITESPACE.test(text[probe] as string)) probe += 1;
      push(tokens, text[probe] === ':' ? 'key' : 'string', value, index);
      index = after;
      continue;
    }

    const numberMatch = NUMBER.exec(rest);
    if (numberMatch) {
      push(tokens, 'number', numberMatch[0], index);
      index += numberMatch[0].length;
      continue;
    }

    const literalMatch = LITERAL.exec(rest);
    if (literalMatch) {
      const value = literalMatch[0];
      push(tokens, value === 'null' ? 'null' : 'boolean', value, index);
      index += value.length;
      continue;
    }

    if (PUNCTUATION.has(char)) {
      push(tokens, 'punctuation', char, index);
      index += 1;
      continue;
    }

    // 截断载荷 / 非 JSON 文本：吃到下一个可识别位置为止，整段作为 plain
    let end = index + 1;
    while (end < text.length && !isBoundary(text[end] as string)) end += 1;
    push(tokens, 'plain', text.slice(index, end), index);
    index = end;
  }

  return tokens;
}
