import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface ChatMessageMarkdownProps {
  content: string;
}

function isSafeHref(href?: string): boolean {
  if (!href) return false;
  const trimmed = href.trim();
  return /^(https?:\/\/|mailto:)/i.test(trimmed);
}

export const ChatMessageMarkdown: React.FC<ChatMessageMarkdownProps> = ({ content }) => {
  return (
    <div className="text-sm leading-relaxed break-words space-y-1.5 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => (
            <p className="whitespace-pre-wrap break-words m-0 leading-relaxed">{children}</p>
          ),
          a: ({ href, children }) => {
            if (!isSafeHref(href)) {
              return <span>{children}</span>;
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-[#5B5FC7] dark:text-[#8A90FF] underline break-all hover:opacity-85"
              >
                {children}
              </a>
            );
          },
          ul: ({ children }) => (
            <ul className="pl-5 my-1 space-y-0.5 list-disc">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="pl-5 my-1 space-y-0.5 list-decimal">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-[3px] border-[#5B5FC7] dark:border-[#7F85F5] pl-2.5 my-1 text-foreground/85 italic">
              {children}
            </blockquote>
          ),
          pre: ({ children }) => (
            <pre className="my-1.5 p-2.5 rounded-md bg-black/10 dark:bg-black/40 overflow-x-auto text-xs font-mono">
              {children}
            </pre>
          ),
          code: ({ className, children }) => {
            const isBlock = Boolean(className && /language-/.test(className));
            if (isBlock) {
              return <code className={className}>{children}</code>;
            }
            return (
              <code className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono text-[12.5px]">
                {children}
              </code>
            );
          },
          table: ({ children }) => (
            <div className="my-1.5 overflow-x-auto rounded-md border border-border/70 bg-background/60">
              <table className="w-full border-collapse text-xs">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-black/5 dark:bg-white/10">{children}</thead>
          ),
          th: ({ children }) => (
            <th className="font-semibold text-left px-2.5 py-1.5 border-b border-border/70 whitespace-nowrap">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-2.5 py-1.5 border-b border-border/50 align-top">
              {children}
            </td>
          ),
          strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
          del: ({ children }) => <del className="line-through opacity-80">{children}</del>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
