import React from 'react';

const SQL_KW_REGEX =
  /\b(CREATE|OR|REPLACE|ALTER|DROP|TABLE|VIEW|INDEX|TYPE|ENUM|AS|PRIMARY|KEY|FOREIGN|REFERENCES|CONSTRAINT|UNIQUE|NOT|NULL|DEFAULT|CHECK|AUTO_INCREMENT|AUTOINCREMENT|IDENTITY|GENERATED|BY|ALWAYS|ON|DELETE|UPDATE|CASCADE|SET|RESTRICT|NO|ACTION|INSERT|INTO|VALUES|SELECT|FROM|WHERE|INNER|LEFT|RIGHT|OUTER|JOIN|GROUP|ORDER|HAVING|LIMIT|OFFSET|AND|IF|EXISTS|ENGINE|CHARSET|COLLATE|COMMENT|IS|USING|DISTINCT|ASC|DESC|LIKE|IN|COUNT|SUM|AVG|MIN|MAX|COALESCE|BEGIN|COMMIT|ROLLBACK|TRUE|FALSE)\b/i;

const SQL_TYPES_REGEX =
  /\b(INTEGER|INT|BIGINT|SMALLINT|TINYINT|DECIMAL|NUMERIC|REAL|FLOAT|DOUBLE|VARCHAR2?|NVARCHAR|CHAR|TEXT|CLOB|BOOLEAN|BOOL|BIT|DATE|DATETIME2?|TIMESTAMP|TIMESTAMPTZ|TIME|ZONE|WITH|UUID|UNIQUEIDENTIFIER|JSONB?|BYTEA|BLOB|LONGBLOB|VARBINARY|RAW|NUMBER|SERIAL|BIGSERIAL|MAX)\b/i;

interface SqlHighlightProps {
  code: string;
  language?: 'sql' | 'code' | 'json';
  showLineNumbers?: boolean;
  className?: string;
}

function renderSqlLine(line: string, lineIdx: number): React.ReactNode {
  const commentIdx = line.indexOf('--');
  let codePart = line;
  let commentPart = '';
  if (commentIdx !== -1) {
    // Make sure -- isn't inside single quotes
    const before = line.slice(0, commentIdx);
    const quotes = (before.match(/'/g) || []).length;
    if (quotes % 2 === 0) {
      codePart = before;
      commentPart = line.slice(commentIdx);
    }
  }

  const tokens = codePart.split(
    /('(?:''|[^'])*'|`[^`]*`|"[^"]*"|\[[^\]]*\]|\b\d+(?:\.\d+)?\b|[(),;=.*<>!]+|\s+)/g
  );

  return (
    <span key={lineIdx} className="inline">
      {tokens.map((tok, i) => {
        if (!tok) return null;
        if (tok.startsWith("'") && tok.endsWith("'")) {
          return (
            <span key={i} className="text-[#86EFAC]">
              {tok}
            </span>
          );
        }
        if (
          (tok.startsWith('`') && tok.endsWith('`')) ||
          (tok.startsWith('"') && tok.endsWith('"')) ||
          (tok.startsWith('[') && tok.endsWith(']'))
        ) {
          return (
            <span key={i} className="text-[#FDE68A]">
              {tok}
            </span>
          );
        }
        if (/^\d+(\.\d+)?$/.test(tok)) {
          return (
            <span key={i} className="text-[#C4B5FD]">
              {tok}
            </span>
          );
        }
        if (SQL_KW_REGEX.test(tok) && tok.match(/^[A-Za-z_]+$/)) {
          return (
            <span key={i} className="text-[#60A5FA] font-medium">
              {tok}
            </span>
          );
        }
        if (SQL_TYPES_REGEX.test(tok) && tok.match(/^[A-Za-z0-9_]+$/)) {
          return (
            <span key={i} className="text-[#67E8F9]">
              {tok}
            </span>
          );
        }
        return <span key={i}>{tok}</span>;
      })}
      {commentPart && <span className="text-[#68758E] italic">{commentPart}</span>}
    </span>
  );
}

function renderJsonLine(line: string, lineIdx: number): React.ReactNode {
  const parts = line.split(/("(?:\\.|[^"])*"\s*:|"(?:\\.|[^"])*"|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?)/g);
  return (
    <span key={lineIdx}>
      {parts.map((p, i) => {
        if (!p) return null;
        if (p.endsWith(':') && p.startsWith('"')) {
          return (
            <span key={i} className="text-[#7DD3FC]">
              {p.slice(0, -1)}
              <span className="text-[#94A0B8]">:</span>
            </span>
          );
        }
        if (p.startsWith('"')) {
          return (
            <span key={i} className="text-[#86EFAC]">
              {p}
            </span>
          );
        }
        if (/^(true|false|null)$/.test(p)) {
          return (
            <span key={i} className="text-[#60A5FA]">
              {p}
            </span>
          );
        }
        if (/^-?\d+(\.\d+)?$/.test(p)) {
          return (
            <span key={i} className="text-[#C4B5FD]">
              {p}
            </span>
          );
        }
        return <span key={i}>{p}</span>;
      })}
    </span>
  );
}

export const SqlHighlight: React.FC<SqlHighlightProps> = ({
  code,
  language = 'sql',
  showLineNumbers = true,
  className = '',
}) => {
  const lines = code.split('\n');

  return (
    <pre
      className={`font-mono text-[12px] leading-[1.65] text-[#D8DEE9] overflow-auto select-text ${className}`}
    >
      <code>
        {lines.map((line, idx) => (
          <div key={idx} className="flex min-w-max">
            {showLineNumbers && (
              <span
                aria-hidden="true"
                className="select-none w-10 pr-3 text-right text-[#4F5B73] tabular-nums shrink-0"
              >
                {idx + 1}
              </span>
            )}
            <span className="pr-4 whitespace-pre">
              {language === 'sql'
                ? renderSqlLine(line, idx)
                : language === 'json'
                  ? renderJsonLine(line, idx)
                  : line}
            </span>
          </div>
        ))}
      </code>
    </pre>
  );
};
