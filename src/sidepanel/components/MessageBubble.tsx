import React, { useState } from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { dracula } from "react-syntax-highlighter/dist/esm/styles/prism";
import "katex/dist/katex.min.css";

interface Props {
  role: "user" | "assistant" | "system";
  content: string;
}

type CodeProps = React.ComponentPropsWithoutRef<"code"> &
  ExtraProps & {
    inline?: boolean;
  };

export const MessageBubble: React.FC<Props> = ({ role, content }) => {
  const isUser = role === "user";
  const isAssistant = role === "assistant";
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch (err) {
      console.warn("[SocraticCoach] Failed to copy message", err);
    }
  };

  const markdownComponents: Components = {
    code({ inline, className, children, node, ...props }: CodeProps) {
      const match = /language-(\w+)/.exec(className ?? "");
      if (!inline && match) {
        return (
          <SyntaxHighlighter
            {...props}
            style={dracula}
            language={match[1]}
            PreTag="div"
          >
            {String(children).replace(/\n$/, "")}
          </SyntaxHighlighter>
        );
      }

      return (
        <code {...props} className={className ?? "px-1 py-0.5 rounded bg-gray-100"}>
          {children}
        </code>
      );
    }
  };

  return (
    <div className={`flex w-full mb-3 ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`
          relative max-w-[85%] px-3 py-2 rounded-lg text-sm leading-relaxed ${
            isAssistant ? "pr-14" : ""
          }
          ${
            isUser
              ? "bg-blue-600 text-white"
              : "bg-gray-50 text-gray-900 border border-gray-200"
          }
        `}
      >
        {isAssistant && (
          <button
            type="button"
            onClick={handleCopy}
            className="absolute right-2 top-2 text-[10px] px-1.5 py-0.5 rounded bg-gray-200 text-gray-700 hover:bg-gray-300"
          >
            {copied ? "Copied" : "Copy"}
          </button>
        )}

        <ReactMarkdown
          remarkPlugins={[remarkMath]}
          rehypePlugins={[rehypeKatex]}
          components={markdownComponents}
        >
          {content}
        </ReactMarkdown>
      </div>
    </div>
  );
};
