'use client';

import React, { useRef, useState } from 'react';
import {
  Bold,
  CheckCircle2,
  Eye,
  Heading2,
  Link2,
  List,
  Pencil,
} from 'lucide-react';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
}

function renderFormattedInline(text: string): React.ReactNode[] {
  const segments = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g);
  return segments.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#171c18]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const href = linkMatch[2].trim();
      const safeHref =
        href.startsWith('https://') || href.startsWith('http://') || href.startsWith('/')
          ? href
          : '#';
      return (
        <a
          key={idx}
          href={safeHref}
          target={safeHref.startsWith('http') ? '_blank' : undefined}
          rel={safeHref.startsWith('http') ? 'noopener noreferrer' : undefined}
          className="text-[#1b5e20] font-semibold underline hover:text-[#388e3c]"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function SafeFormattedPreview({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-2.5 text-sm text-[#4a554a] leading-relaxed">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-sm font-extrabold text-[#1b5e20] pt-1">
              {renderFormattedInline(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="text-base font-extrabold text-[#171c18] pt-2">
              {renderFormattedInline(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith('- ')) {
          return (
            <div key={idx} className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#388e3c] shrink-0 mt-1" />
              <span>{renderFormattedInline(line.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderFormattedInline(line)}</p>;
      })}
    </div>
  );
}

export function RichTextEditor({
  value,
  onChange,
  placeholder = 'Write formatted policy or page content...',
  rows = 12,
}: RichTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');

  const insertSnippet = (before: string, after = '', fallbackText = 'text') => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${value ? '\n' : ''}${before}${fallbackText}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end) || fallbackText;
    const updated = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(updated);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + before.length + selected.length + after.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  return (
    <div className="border border-[#e6ebe6] rounded-xl overflow-hidden bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#f5f7f5] border-b border-[#e6ebe6]">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => insertSnippet('\n## ', '', 'Section Heading')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-xs font-bold text-[#171c18]"
          >
            <Heading2 className="w-3.5 h-3.5 text-[#1b5e20]" />
            <span>Heading</span>
          </button>
          <button
            type="button"
            onClick={() => insertSnippet('**', '**', 'important text')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-xs font-bold text-[#171c18]"
          >
            <Bold className="w-3.5 h-3.5 text-[#1b5e20]" />
            <span>Bold</span>
          </button>
          <button
            type="button"
            onClick={() => insertSnippet('\n- ', '', 'Bullet point detail')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-xs font-bold text-[#171c18]"
          >
            <List className="w-3.5 h-3.5 text-[#1b5e20]" />
            <span>Bullet</span>
          </button>
          <button
            type="button"
            onClick={() => insertSnippet('[', '](/contact)', 'Contact Support')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e6ebe6] hover:border-[#1b5e20] text-xs font-bold text-[#171c18]"
          >
            <Link2 className="w-3.5 h-3.5 text-[#1b5e20]" />
            <span>Link</span>
          </button>
        </div>

        <div className="flex items-center bg-white rounded-lg border border-[#e6ebe6] p-0.5 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab('edit')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded ${
              tab === 'edit' ? 'bg-[#1b5e20] text-white' : 'text-[#4a554a]'
            }`}
          >
            <Pencil className="w-3 h-3" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('preview')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded ${
              tab === 'preview' ? 'bg-[#1b5e20] text-white' : 'text-[#4a554a]'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {tab === 'edit' ? (
        <textarea
          ref={textareaRef}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full p-4 text-xs font-mono text-[#171c18] focus:outline-none resize-y leading-relaxed"
        />
      ) : (
        <div className="p-5 min-h-[240px] bg-white">
          <SafeFormattedPreview content={value} />
        </div>
      )}
    </div>
  );
}
