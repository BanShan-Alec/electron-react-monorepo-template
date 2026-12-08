import { memo, useMemo } from 'react';
import { tokenizeJson } from '../utils/json-highlight';

export interface JsonBlockProps {
  /** 已格式化（prettyJson）的 JSON 文本 */
  text: string;
}

/** 带语法着色的 JSON 文本块：token 由纯函数产出，按 start 偏移做 key */
export const JsonBlock = memo(function JsonBlock({ text }: JsonBlockProps): React.JSX.Element {
  const tokens = useMemo(() => tokenizeJson(text), [text]);

  return (
    <pre className="payload">
      {tokens.map((token) => (
        <span key={token.start} className={`tok-${token.type}`}>
          {token.value}
        </span>
      ))}
    </pre>
  );
});
