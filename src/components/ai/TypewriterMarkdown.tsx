import { useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { markdownComponents } from "./markdownComponents";

export const TypewriterMarkdown = ({ text, speed = 15 }: { text: string; speed?: number }) => {
  const [displayedText, setDisplayedText] = useState("");

  if (!text.startsWith(displayedText)) {
    setDisplayedText("");
  }

  useEffect(() => {
    if (displayedText.length < text.length) {
      const timer = setTimeout(() => {
        const diff = text.length - displayedText.length;
        const chunkSize = diff > 100 ? 10 : diff > 30 ? 4 : 1;
        setDisplayedText(text.slice(0, displayedText.length + chunkSize));
        window.dispatchEvent(new CustomEvent("taskpilot:ai-typewriter-tick"));
      }, speed);
      return () => clearTimeout(timer);
    }
  }, [text, displayedText, speed]);

  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{displayedText}</ReactMarkdown>;
};
