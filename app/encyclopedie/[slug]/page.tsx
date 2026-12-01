'use client';

import React, { useState, useEffect, useCallback, useRef, memo, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import {
  ArrowLeft, Loader2, Calendar, Tag, Clock,
  Eye, BookOpen, Globe, ExternalLink,
  Flag, Star, ArrowRight, Share2,
  ChevronUp, Hash, Sparkles, Link2
} from 'lucide-react';
import FavoriteButton from '@/components/FavoriteButton';
import { useWordDefinition } from '@/lib/hooks/useWordDefinition';
import { WordDefinitionPopover } from '@/components/WordDefinitionPopover';
import { NotesplitContainer } from '@/components/NotesplitContainer';
import { useLanguage } from '@/lib/contexts/LanguageContext';

// ============================================================================
// TYPES
// ============================================================================

interface Category {
  id: string;
  name_fr: string;
  name_en: string;
  color: string;
}

interface LinkedEvent {
  id: string;
  title_fr: string;
  title_en: string;
  year: number;
  country: string;
  importance: number;
  event_month?: number;
  event_day?: number;
  desc_fr?: string;
  desc_en?: string;
}

interface RelatedArticle {
  id: string;
  title_fr: string;
  title_en: string;
  image_url: string;
  summary_fr: string;
  summary_en: string;
  slug: string;
  categories: Category;
}

interface Article {
  id: string;
  title_fr: string;
  title_en: string;
  content_fr: string;
  content_en: string;
  summary_fr: string;
  summary_en: string;
  image_url: string;
  category_id: string;
  created_at: string;
  slug: string;
  view_count?: number;
  reading_time?: number;
  wikipedia_url?: string;
  audio_url?: string;
  categories: Category;
  linked_events?: LinkedEvent[];
  sources?: string[];
  timeline?: Array<{
    year: string;
    title_fr: string;
    title_en: string;
    description_fr?: string;
    description_en?: string;
  }>;
}

// ============================================================================
// CAURIS ICON
// ============================================================================

const CaurisIcon = memo(({ className }: { className?: string }) => (
  <svg viewBox="0 0 100 100" className={className} fill="currentColor">
    <path d="M50 5C30 5 15 25 15 50C15 75 30 95 50 95C70 95 85 75 85 50C85 25 70 5 50 5ZM50 85C35 85 25 70 25 50C25 30 35 15 50 15C65 15 75 30 75 50C75 70 65 85 50 85Z" />
    <path d="M50 25C48 25 46 40 46 50C46 60 48 75 50 75C52 75 54 60 54 50C54 40 52 25 50 25Z" />
    <path d="M35 40L42 42M35 50L42 50M35 60L42 58M65 40L58 42M65 50L58 50M65 60L58 58"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
  </svg>
));
CaurisIcon.displayName = 'CaurisIcon';

// ============================================================================
// STAR FIELD
// ============================================================================

const StarField = memo(({ mousePos }: { mousePos: { x: number; y: number } }) => {
  const stars = useMemo(() =>
    Array.from({ length: 80 }).map((_, i) => ({
      id: i,
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: Math.random() * 1.4 + 0.4,
      depth: Math.random() * 10 + 3,
      duration: Math.random() * 4 + 2,
      delay: Math.random() * 3,
    })), []);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none" aria-hidden="true">
      <div
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[400px] rounded-full opacity-[0.06]"
        style={{
          background: 'radial-gradient(ellipse, #D4AF37 0%, transparent 70%)',
          filter: 'blur(80px)',
        }}
      />
      <div
        className="absolute bottom-0 right-0 w-[400px] h-[400px] rounded-full opacity-[0.04]"
        style={{
          background: 'radial-gradient(circle, #9370DB 0%, transparent 70%)',
          filter: 'blur(100px)',
        }}
      />

      {stars.map(star => (
        <motion.div
          key={star.id}
          className="absolute rounded-full bg-white"
          style={{
            left: `${star.x}%`,
            top: `${star.y}%`,
            width: star.size,
            height: star.size,
          }}
          animate={{
            x: mousePos.x * star.depth,
            y: mousePos.y * star.depth,
            opacity: [0.15, 0.6, 0.15],
          }}
          transition={{
            opacity: { duration: star.duration, repeat: Infinity, delay: star.delay, ease: 'easeInOut' },
            x: { type: 'spring', stiffness: 25, damping: 20 },
            y: { type: 'spring', stiffness: 25, damping: 20 },
          }}
        />
      ))}
    </div>
  );
});
StarField.displayName = 'StarField';

// ============================================================================
// LOADING SCREEN
// ============================================================================

const LoadingScreen = memo(({ lang }: { lang: 'fr' | 'en' }) => (
  <motion.div
    initial={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.6 }}
    className="fixed inset-0 z-[9999] bg-[#020111] flex flex-col items-center justify-center gap-8"
  >
    <motion.div
      animate={{ rotate: 360 }}
      transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
    >
      <CaurisIcon className="w-20 h-20 text-[#D4AF37]" />
    </motion.div>
    <motion.p
      animate={{ opacity: [0.4, 1, 0.4] }}
      transition={{ duration: 1.5, repeat: Infinity }}
      className="text-[#D4AF37] text-xs tracking-[0.4em] font-light uppercase"
    >
      {lang === 'fr' ? 'L Afrique doit se réunir...' : 'Africa must unite...'}
    </motion.p>
  </motion.div>
));
LoadingScreen.displayName = 'LoadingScreen';

// ============================================================================
// READING PROGRESS BAR
// ============================================================================

const ReadingProgress = memo(({ color }: { color: string }) => {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      const el = document.documentElement;
      const total = el.scrollHeight - el.clientHeight;
      setProgress(total > 0 ? (el.scrollTop / total) * 100 : 0);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className="fixed top-0 left-0 right-0 z-[60] h-[2px] bg-white/5">
      <motion.div
        className="h-full rounded-full"
        style={{
          width: `${progress}%`,
          background: `linear-gradient(90deg, ${color}, #ffffff)`,
          boxShadow: `0 0 8px ${color}`,
          transition: 'width 0.1s linear',
        }}
      />
    </div>
  );
});
ReadingProgress.displayName = 'ReadingProgress';

// ============================================================================
// TABLE OF CONTENTS
// ============================================================================

interface TocItem {
  id: string;
  text: string;
  level: 'h2' | 'h3';
}

const TableOfContents = memo(({ items, lang, catColor }: {
  items: TocItem[];
  lang: 'fr' | 'en';
  catColor: string;
}) => {
  const [activeId, setActiveId] = useState('');
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (items.length === 0) return;
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) setActiveId(entry.target.id);
        });
      },
      { rootMargin: '-20% 0% -70% 0%' }
    );

    items.forEach(item => {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [items]);

  if (items.length < 2) return null;

  return (
    <div className="relative w-full">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="lg:hidden w-full flex items-center justify-between p-4 bg-white/[0.03] border border-white/10 rounded-xl mb-4 text-gray-400 hover:text-white transition-colors"
      >
        <div className="flex items-center gap-2 text-sm font-bold">
          <Hash size={14} style={{ color: catColor }} />
          {lang === 'fr' ? 'Sommaire' : 'Contents'}
        </div>
        <ChevronUp
          size={16}
          className={`transition-transform duration-200 ${isOpen ? '' : 'rotate-180'}`}
        />
      </button>

      <AnimatePresence>
        {(isOpen || true) && (
          <motion.div
            initial={false}
            className="hidden lg:block sticky top-24 w-full"
          >
            <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-5 w-full">
              <div className="flex items-center gap-2 mb-4">
                <Hash size={13} style={{ color: catColor }} />
                <span className="text-[10px] font-bold tracking-[0.25em] uppercase text-gray-500">
                  {lang === 'fr' ? 'Sommaire' : 'Contents'}
                </span>
              </div>
              <nav className="space-y-1 w-full">
                {items.map(item => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    onClick={e => {
                      e.preventDefault();
                      document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className={`block text-xs py-1.5 transition-all duration-200 break-words ${item.level === 'h3' ? 'pl-3 border-l border-white/10' : ''
                      } ${activeId === item.id
                        ? 'font-bold'
                        : 'text-gray-600 hover:text-gray-300'
                      }`}
                    style={activeId === item.id ? { color: catColor } : {}}
                  >
                    {item.text}
                  </a>
                ))}
              </nav>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="lg:hidden overflow-hidden mb-6 w-full"
          >
            <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-4 space-y-1 w-full">
              {items.map(item => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={e => {
                    e.preventDefault();
                    document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' });
                    setIsOpen(false);
                  }}
                  className={`block text-xs py-1.5 transition-colors break-words ${item.level === 'h3' ? 'pl-3 border-l border-white/10' : ''
                    } ${activeId === item.id ? 'font-bold' : 'text-gray-600'}`}
                  style={activeId === item.id ? { color: catColor } : {}}
                >
                  {item.text}
                </a>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
TableOfContents.displayName = 'TableOfContents';

// ============================================================================
// STRIP FORMATTING
// ============================================================================

function stripFormatting(text: string): string {
  return text
    .replace(/\*\*([\s\S]+?)\*\*/g, '$1')
    .replace(/\*([\s\S]+?)\*/g, '$1')
    .replace(/~~([\s\S]+?)~~/g, '$1')
    .replace(/==([\s\S]+?)==/g, '$1')
    .replace(/\{#[^}]+\}([\s\S]+?)\{\/\}/g, '$1')
    .replace(/\{\+[^}]+\}([\s\S]+?)\{\/\+\}/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

// ============================================================================
// INLINE PARSER
// ============================================================================

function parseInline(text: string, catColor: string): React.ReactNode[] {
  if (!text) return [];

  const result: React.ReactNode[] = [];
  let remaining = text;
  let key = 0;

  while (remaining.length > 0) {
    const boldMatch = remaining.match(/^([\s\S]*?)\*\*([\s\S]+?)\*\*/);
    const italicMatch = remaining.match(/^([\s\S]*?)\*(?!\*)([\s\S]+?)\*(?!\*)/);
    const strikeMatch = remaining.match(/^([\s\S]*?)~~([\s\S]+?)~~/);
    const highlightMatch = remaining.match(/^([\s\S]*?)==([\s\S]+?)==/);
    const colorMatch = remaining.match(/^([\s\S]*?)\{#([^}]+)\}([\s\S]+?)\{\/\}/);
    const sizeMatch = remaining.match(/^([\s\S]*?)\{\+([^}]+)\}([\s\S]+?)\{\/\+\}/);
    const linkMatch = remaining.match(/^([\s\S]*?)\[([^\]]+)\]\(([^)]+)\)/);
    const codeMatch = remaining.match(/^([\s\S]*?)`([^`]+)`/);

    const candidates = [
      { type: 'bold', match: boldMatch, before: boldMatch?.[1] },
      { type: 'italic', match: italicMatch, before: italicMatch?.[1] },
      { type: 'strike', match: strikeMatch, before: strikeMatch?.[1] },
      { type: 'highlight', match: highlightMatch, before: highlightMatch?.[1] },
      { type: 'color', match: colorMatch, before: colorMatch?.[1] },
      { type: 'size', match: sizeMatch, before: sizeMatch?.[1] },
      { type: 'link', match: linkMatch, before: linkMatch?.[1] },
      { type: 'code', match: codeMatch, before: codeMatch?.[1] },
    ].filter(c => c.match !== null && c.before !== undefined) as {
      type: string;
      match: RegExpMatchArray;
      before: string;
    }[];

    if (candidates.length === 0) {
      result.push(<span key={key++}>{remaining}</span>);
      break;
    }

    const best = candidates.reduce((a, b) =>
      a.before.length <= b.before.length ? a : b
    );

    if (best.before.length > 0) {
      result.push(<span key={key++}>{best.before}</span>);
    }

    const m = best.match;

    switch (best.type) {
      case 'bold':
        result.push(<strong key={key++} className="text-white font-bold">{parseInline(m[2], catColor)}</strong>);
        remaining = remaining.slice(best.before.length + 2 + m[2].length + 2);
        break;
      case 'italic':
        result.push(<em key={key++} className="text-gray-200 italic">{parseInline(m[2], catColor)}</em>);
        remaining = remaining.slice(best.before.length + 1 + m[2].length + 1);
        break;
      case 'strike':
        result.push(<s key={key++} className="text-gray-500 line-through">{parseInline(m[2], catColor)}</s>);
        remaining = remaining.slice(best.before.length + 2 + m[2].length + 2);
        break;
      case 'highlight':
        result.push(
          <mark key={key++} className="rounded px-1.5 py-0.5"
            style={{ backgroundColor: `${catColor}30`, color: catColor }}>
            {parseInline(m[2], catColor)}
          </mark>
        );
        remaining = remaining.slice(best.before.length + 2 + m[2].length + 2);
        break;
      case 'color':
        result.push(<span key={key++} style={{ color: m[2] }}>{parseInline(m[3], catColor)}</span>);
        remaining = remaining.slice(best.before.length + 2 + m[2].length + 1 + m[3].length + 3);
        break;
      case 'size': {
        const sizeMap: Record<string, string> = {
          xs: 'text-[11px]', sm: 'text-sm', base: 'text-base',
          lg: 'text-lg', xl: 'text-xl', '2xl': 'text-2xl',
          '3xl': 'text-3xl', '4xl': 'text-4xl',
        };
        result.push(
          <span key={key++} className={sizeMap[m[2]] || 'text-base'}>
            {parseInline(m[3], catColor)}
          </span>
        );
        remaining = remaining.slice(best.before.length + 2 + m[2].length + 1 + m[3].length + 4);
        break;
      }
      case 'link':
        result.push(
          <a key={key++} href={m[3]} target="_blank" rel="noopener noreferrer"
            className="underline underline-offset-2 hover:opacity-80 transition-opacity break-all"
            style={{ color: catColor }}>
            {m[2]}
          </a>
        );
        remaining = remaining.slice(best.before.length + 1 + m[2].length + 2 + m[3].length + 1);
        break;
      case 'code':
        result.push(
          <code key={key++} className="bg-white/10 text-gray-300 px-1.5 py-0.5 rounded text-[13px] font-mono break-words">
            {m[2]}
          </code>
        );
        remaining = remaining.slice(best.before.length + 1 + m[2].length + 1);
        break;
      default:
        result.push(<span key={key++}>{remaining}</span>);
        remaining = '';
    }
  }

  return result;
}

// ============================================================================
// ENRICHED TEXT RENDERER WITH WORD DEFINITIONS
// ============================================================================

interface EnrichedTextProps {
  text: string;
  lang: 'fr' | 'en';
  catColor: string;
  enableDefinitions: boolean;
}

const EnrichedTextRenderer = memo(
  ({ text, lang, catColor, enableDefinitions }: EnrichedTextProps) => {
    const { definition, isLoading, isOpen, currentWord, lookupWord, closePopover } = useWordDefinition(lang);

    const handleWordClick = useCallback(
      async (word: string, e: React.MouseEvent<HTMLSpanElement>) => {
        if (!enableDefinitions) return;
        e.stopPropagation();
        await lookupWord(word);
      },
      [enableDefinitions, lookupWord]
    );

    const shouldBeClickable = useCallback((word: string): boolean => {
      if (!enableDefinitions) return false;
      const clean = word.replace(/[-_]/g, '').toLowerCase();
      if (clean.length < 4) return false;
      if (lang === 'fr') {
        return /^[a-zàâäéèêëïîôùûüÿœæç]+$/i.test(clean);
      }
      return /^[a-z]+$/.test(clean);
    }, [enableDefinitions, lang]);

    const words = text.split(/(\s+)/);

    return (
      <div className="relative w-full">
        <div className="text-gray-300 leading-relaxed text-base md:text-[17px] break-words">
          {words.map((word, idx) => {
            const cleanWord = word.replace(/[-_.,!?;:'"()[\]]/g, '').toLowerCase();
            const clickable = shouldBeClickable(cleanWord);

            if (!clickable) return <span key={idx}>{word}</span>;

            return (
              <span
                key={idx}
                onClick={(e) => handleWordClick(cleanWord, e)}
                className="cursor-help hover:text-[#D4AF37] transition-colors underline decoration-dotted decoration-[#D4AF37]/30 underline-offset-2"
              >
                {word}
              </span>
            );
          })}
        </div>

        <WordDefinitionPopover
          definition={definition}
          isOpen={isOpen}
          onClose={closePopover}
          lang={lang}
          word={currentWord}
        />
      </div>
    );
  }
);
EnrichedTextRenderer.displayName = 'EnrichedTextRenderer';

// ============================================================================
// CONTENT RENDERER
// ============================================================================

const ContentRenderer = memo(({ text, lang, catColor }: {
  text: string;
  lang: 'fr' | 'en';
  catColor: string;
}) => {
  if (!text?.trim()) {
    return (
      <div className="flex flex-col items-center gap-4 py-12 text-center w-full">
        <CaurisIcon className="w-12 h-12 text-gray-800" />
        <p className="text-gray-600 text-sm italic">
          {lang === 'fr'
            ? "Ce contenu n'est pas encore disponible dans cette langue."
            : 'This content is not yet available in this language.'}
        </p>
      </div>
    );
  }

  let h2Count = 0;

  const isMarkdownImage = (line: string) => /!\[[^\]]*\]\([^)]+\)/.test(line);
  const isRawImageUrl = (line: string) =>
    /^https?:\/\/[^\s]+\.(?:png|jpg|jpeg|webp|gif|svg)(\?[^\s]*)?$/i.test(line.trim());

  const parseMarkdownImage = (line: string) => {
    const match = line.match(/!\[([^\]]*)\]\(([^)]+)\)/);
    if (!match) return null;
    return { alt: match[1] || '', url: match[2] };
  };

  const renderImage = (url: string, alt: string, key: number) => (
    <motion.figure key={key}
      initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }} transition={{ duration: 0.5 }}
      className="my-8 flex flex-col items-center w-full">
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-black/30 w-full flex justify-center items-center">
        <img src={url} alt={alt || 'Image'} loading="lazy"
          className="block max-h-[600px] w-auto max-w-full object-contain mx-auto rounded-xl"
          onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
      </div>
      {alt && (
        <figcaption className="mt-2 text-center text-gray-500 text-xs italic break-words w-full px-4">{alt}</figcaption>
      )}
    </motion.figure>
  );

  return (
    <>
      {text.split('\n').map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-2 w-full" />;

        // Séparateur ---
        if (trimmed === '---' || trimmed === '***') {
          return (
            <div key={i} className="my-8 flex items-center gap-4 w-full">
              <div className="flex-1 h-px"
                style={{ background: `linear-gradient(90deg, transparent, ${catColor}40, transparent)` }} />
              <span style={{ color: `${catColor}60` }}><CaurisIcon className="w-4 h-4" /></span>
              <div className="flex-1 h-px"
                style={{ background: `linear-gradient(90deg, transparent, ${catColor}40, transparent)` }} />
            </div>
          );
        }

        // ## H2
        if (trimmed.startsWith('## ')) {
          const headingText = trimmed.slice(3);
          const cleanText = stripFormatting(headingText);
          const id = `section-${cleanText.toLowerCase().normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}`;
          h2Count++;
          return (
            <motion.h2 key={i} id={id}
              initial={{ opacity: 0, x: -10 }} whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }} transition={{ duration: 0.4 }}
              className="flex items-center gap-3 text-xl md:text-2xl font-serif font-bold text-white mt-12 mb-5 pb-3 scroll-mt-24 w-full break-words"
              style={{ borderBottom: `1px solid ${catColor}20` }}>
              <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-mono font-bold text-black"
                style={{ backgroundColor: catColor }}>
                {h2Count}
              </span>
              <span>{parseInline(headingText, catColor)}</span>
            </motion.h2>
          );
        }

        // # H3
        if (trimmed.startsWith('# ')) {
          const headingText = trimmed.slice(2);
          const cleanText = stripFormatting(headingText);
          const id = `subsection-${cleanText.toLowerCase().normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}`;
          return (
            <h3 key={i} id={id}
              className="text-lg font-serif font-bold mt-8 mb-3 scroll-mt-24 w-full break-words"
              style={{ color: catColor }}>
              {parseInline(headingText, catColor)}
            </h3>
          );
        }

        // > Blockquote
        if (trimmed.startsWith('> ')) {
          return (
            <motion.blockquote key={i}
              initial={{ opacity: 0, x: -8 }} whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }} className="relative my-6 pl-6 py-1 w-full">
              <div className="absolute left-0 top-0 bottom-0 w-1 rounded-full"
                style={{ backgroundColor: catColor }} />
              <p className="text-gray-300 italic text-base leading-relaxed break-words">
                {parseInline(trimmed.slice(2), catColor)}
              </p>
            </motion.blockquote>
          );
        }

        // - Liste
        if (trimmed.startsWith('- ')) {
          return (
            <div key={i} className="flex items-start gap-3 mb-3 ml-2 w-full">
              <span className="flex-shrink-0 w-1.5 h-1.5 rounded-full mt-2.5"
                style={{ backgroundColor: catColor }} />
              <p className="text-gray-300 leading-[1.9] text-base md:text-[17px] flex-1 break-words min-w-0">
                {parseInline(trimmed.slice(2), catColor)}
              </p>
            </div>
          );
        }

        // Image Markdown
        if (isMarkdownImage(trimmed)) {
          const parsed = parseMarkdownImage(trimmed);
          if (parsed) return renderImage(parsed.url, parsed.alt, i);
        }

        // URL brute image
        if (isRawImageUrl(trimmed)) return renderImage(trimmed, '', i);

        // Texte normal
        return (
          <p key={i} className="mb-5 text-gray-300 leading-[1.9] text-base md:text-[17px] break-words w-full">
            {parseInline(trimmed, catColor)}
          </p>
        );
      })}
    </>
  );
});
ContentRenderer.displayName = 'ContentRenderer';

// ============================================================================
// ARTICLE TIMELINE ENTRY
// ============================================================================

const TimelineEntry = memo(({ entry, lang, catColor }: {
  entry: {
    year: string;
    title_fr: string;
    title_en: string;
    description_fr?: string;
    description_en?: string;
  };
  lang: 'fr' | 'en';
  catColor: string;
}) => {
  const title = lang === 'fr' ? entry.title_fr : entry.title_en;
  const description = lang === 'fr' ? entry.description_fr : entry.description_en;

  return (
    <motion.div
      initial={{ opacity: 0, x: -12 }}
      whileInView={{ opacity: 1, x: 0 }}
      viewport={{ once: true }}
      className="relative flex gap-4 group w-full"
    >
      {/* Point timeline */}
      <div className="flex flex-col items-center flex-shrink-0">
        <div
          className="w-3 h-3 rounded-full border-2 border-black"
          style={{ backgroundColor: catColor, boxShadow: `0 0 10px ${catColor}` }}
        />
        <div
          className="flex-1 w-px mt-2"
          style={{ backgroundColor: `${catColor}30` }}
        />
      </div>

      {/* Contenu */}
      <div className="flex-1 pb-6 min-w-0 break-words">
        <div className="flex items-center gap-2 mb-1">
          <span
            className="font-mono font-bold text-sm"
            style={{ color: catColor }}
          >
            {entry.year}
          </span>
        </div>
        <h4 className="text-white font-bold text-sm mb-1 group-hover:text-[color:var(--cat)] transition-colors break-words"
          style={{ '--cat': catColor } as React.CSSProperties}>
          {title}
        </h4>
        {description && (
          <p className="text-gray-500 text-xs leading-relaxed break-words">
            {description}
          </p>
        )}
      </div>
    </motion.div>
  );
});
TimelineEntry.displayName = 'TimelineEntry';

// ============================================================================
// LINKED EVENT CARD
// ============================================================================

const LinkedEventCard = memo(({ event, lang, catColor }: {
  event: LinkedEvent;
  lang: 'fr' | 'en';
  catColor: string;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [isInView, setIsInView] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '-40px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const title = lang === 'fr' ? event.title_fr : event.title_en;
  const desc = lang === 'fr' ? event.desc_fr : event.desc_en;

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 12 }}
      animate={isInView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.4 }}
      className="group relative flex gap-0 bg-white/[0.02] border border-white/[0.07] rounded-2xl overflow-hidden hover:border-white/15 transition-all duration-300 w-full"
      style={{ '--cat': catColor } as React.CSSProperties}
    >
      <div
        className="flex-shrink-0 flex flex-col items-center justify-center px-4 py-4 min-w-[64px]"
        style={{ borderRight: `1px solid ${catColor}20` }}
      >
        <span
          className="font-mono font-bold text-base leading-none"
          style={{ color: catColor }}
        >
          {Math.abs(event.year)}
        </span>
        {event.year < 0 && (
          <span className="text-gray-700 text-[8px] font-mono mt-0.5">av. J-C</span>
        )}
        {event.event_day && event.event_month && (
          <span className="text-gray-600 text-[9px] font-mono mt-1">
            {String(event.event_day).padStart(2, '0')}/{String(event.event_month).padStart(2, '0')}
          </span>
        )}
      </div>

      <div className="flex-1 min-w-0 p-4">
        <h4
          className="text-white font-bold text-sm mb-1 line-clamp-1 group-hover:transition-colors duration-300 break-words"
          style={{ '--hover': catColor } as React.CSSProperties}
        >
          <span className="group-hover:text-[var(--hover)] transition-colors duration-300">
            {title}
          </span>
        </h4>
        {desc && (
          <p className="text-gray-600 text-xs line-clamp-2 leading-relaxed mb-2 break-words">
            {desc}
          </p>
        )}
        <div className="flex items-center gap-2">
          {event.country && (
            <span className="text-gray-700 text-[10px] font-mono break-words">{event.country}</span>
          )}
          <span className="ml-auto text-[10px] flex-shrink-0" style={{ color: `${catColor}70` }}>
            {'★'.repeat(event.importance)}
          </span>
        </div>
      </div>
    </motion.div>
  );
});
LinkedEventCard.displayName = 'LinkedEventCard';

// ============================================================================
// RELATED ARTICLE CARD
// ============================================================================

const RelatedArticleCard = memo(({ article, lang }: {
  article: RelatedArticle;
  lang: 'fr' | 'en';
}) => {
  const title = lang === 'fr' ? article.title_fr : article.title_en;
  const summary = lang === 'fr' ? article.summary_fr : article.summary_en;
  const catColor = article.categories?.color || '#D4AF37';

  return (
    <Link href={`/encyclopedie/${article.slug}`} className="group block w-full">
      <div className="relative bg-white/[0.02] border border-white/[0.07] rounded-2xl overflow-hidden hover:border-white/15 transition-all duration-300 w-full">
        <div
          className="absolute left-0 top-0 bottom-0 w-0.5"
          style={{ backgroundColor: catColor, opacity: 0.5 }}
        />

        <div className="flex gap-3 p-4 pl-5 w-full">
          {article.image_url && (
            <div className="relative flex-shrink-0 w-14 h-14 rounded-xl overflow-hidden bg-[#06060f] border border-white/[0.06]">
              <img
                src={article.image_url}
                alt=""
                aria-hidden="true"
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover opacity-35 blur-md scale-125 pointer-events-none"
              />
              <img
                src={article.image_url}
                alt=""
                loading="lazy"
                className="relative z-[1] w-full h-full object-contain p-0.5 group-hover:scale-105 transition-transform duration-400"
              />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <h4 className="text-white text-sm font-bold line-clamp-1 mb-1 group-hover:text-[#D4AF37] transition-colors duration-300 break-words">
              {title}
            </h4>
            <p className="text-gray-600 text-xs line-clamp-2 leading-relaxed break-words">
              {summary}
            </p>
          </div>

          <ArrowRight
            size={14}
            className="flex-shrink-0 text-gray-700 group-hover:text-[#D4AF37] group-hover:translate-x-1 transition-all duration-300 self-center"
          />
        </div>
      </div>
    </Link>
  );
});
RelatedArticleCard.displayName = 'RelatedArticleCard';

// ============================================================================
// SCROLL TO TOP
// ============================================================================

const ScrollToTop = memo(({ catColor }: { catColor: string }) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => setVisible(window.scrollY > 600);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (!visible) return null;

  return (
    <motion.button
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      whileHover={{ scale: 1.1 }}
      whileTap={{ scale: 0.9 }}
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className="fixed bottom-8 right-6 z-30 w-10 h-10 rounded-full flex items-center justify-center border border-white/10 backdrop-blur-sm transition-all"
      style={{
        backgroundColor: `${catColor}20`,
        boxShadow: `0 0 20px ${catColor}30`,
      }}
    >
      <ChevronUp size={18} style={{ color: catColor }} />
    </motion.button>
  );
});
ScrollToTop.displayName = 'ScrollToTop';

// ============================================================================
// SHARE BUTTON
// ============================================================================

const ShareButton = memo(({ title, lang }: { title: string; lang: 'fr' | 'en' }) => {
  const [copied, setCopied] = useState(false);

  const handleShare = useCallback(async () => {
    const url = window.location.href;
    const cleanTitle = stripFormatting(title);

    if (navigator.share) {
      await navigator.share({ title: cleanTitle, url });
    } else {
      const shareText = `${cleanTitle}\n${url}`;
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [title]);

  return (
    <motion.button
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.95 }}
      onClick={handleShare}
      className="flex items-center gap-2 px-4 py-2 bg-white/[0.04] backdrop-blur-sm border border-white/10 rounded-xl text-gray-400 hover:text-white hover:border-white/20 transition-all text-xs font-bold"
    >
      {copied
        ? <><Sparkles size={13} className="text-[#D4AF37]" />{lang === 'fr' ? 'Copié !' : 'Copied!'}</>
        : <><Share2 size={13} />{lang === 'fr' ? 'Partager' : 'Share'}</>
      }
    </motion.button>
  );
});
ShareButton.displayName = 'ShareButton';

// ============================================================================
// EXTRACT TOC FROM CONTENT
// ============================================================================

function extractToc(content: string): TocItem[] {
  if (!content) return [];
  const items: TocItem[] = [];
  content.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (trimmed.startsWith('## ')) {
      const raw = trimmed.slice(3);
      const clean = stripFormatting(raw);
      items.push({
        id: `section-${clean.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}`,
        text: clean,
        level: 'h2',
      });
    } else if (trimmed.startsWith('# ')) {
      const raw = trimmed.slice(2);
      const clean = stripFormatting(raw);
      items.push({
        id: `subsection-${clean.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}`,
        text: clean,
        level: 'h3',
      });
    }
  });
  return items;
}

// ============================================================================
// HELPER: Extract domain from URL
// ============================================================================

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace('www.', '');
  } catch {
    return url;
  }
}

// ============================================================================
// AUDIO PLAYER
// ============================================================================

const AudioPlayer = memo(({ audioUrl, lang, catColor }: {
  audioUrl: string;
  lang: 'fr' | 'en';
  catColor: string;
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  const formatTime = (seconds: number): string => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoadedMetadata = () => {
      setDuration(audio.duration);
      setIsLoading(false);
    };
    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      setProgress(
        audio.duration > 0 ? (audio.currentTime / audio.duration) * 100 : 0
      );
    };
    const onEnded = () => {
      setIsPlaying(false);
      setProgress(0);
      setCurrentTime(0);
      if (audio) audio.currentTime = 0;
    };
    const onError = () => {
      setHasError(true);
      setIsLoading(false);
    };
    const onCanPlay = () => setIsLoading(false);

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    audio.addEventListener('canplay', onCanPlay);

    return () => {
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('canplay', onCanPlay);
    };
  }, [audioUrl]);

  const handlePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play()
        .then(() => setIsPlaying(true))
        .catch(() => setHasError(true));
    }
  }, [isPlaying]);

  const handleStop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setIsPlaying(false);
    setProgress(0);
    setCurrentTime(0);
  }, []);

  const handleProgressClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const audio = audioRef.current;
      if (!audio || !duration) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / rect.width;
      const newTime = ratio * duration;
      audio.currentTime = newTime;
      setCurrentTime(newTime);
      setProgress(ratio * 100);
    },
    [duration]
  );

  if (hasError) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center gap-3 px-4 py-2.5 rounded-2xl border w-full"
      style={{
        backgroundColor: `${catColor}08`,
        borderColor: `${catColor}25`,
      }}
    >
      <audio ref={audioRef} src={audioUrl} preload="metadata" />

      <motion.button
        whileHover={{ scale: 1.12 }}
        whileTap={{ scale: 0.9 }}
        onClick={handlePlayPause}
        disabled={isLoading}
        className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-all disabled:opacity-50"
        style={{
          backgroundColor: catColor,
          boxShadow: isPlaying ? `0 0 14px ${catColor}60` : 'none',
        }}
      >
        {isLoading ? (
          <Loader2 className="w-3.5 h-3.5 text-black animate-spin" />
        ) : isPlaying ? (
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-black">
            <rect x="6" y="4" width="4" height="16" rx="1" />
            <rect x="14" y="4" width="4" height="16" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-black ml-0.5">
            <polygon points="5,3 19,12 5,21" />
          </svg>
        )}
      </motion.button>

      <div className="flex flex-col min-w-0 flex-shrink-0 max-w-[120px]">
        <span
          className="text-[10px] font-bold tracking-[0.2em] uppercase leading-none truncate"
          style={{ color: catColor }}
        >
          {isLoading
            ? (lang === 'fr' ? 'Chargement...' : 'Loading...')
            : isPlaying
              ? (lang === 'fr' ? 'Lecture en cours...' : 'Playing...')
              : (lang === 'fr' ? "Écouter l'article" : 'Listen to article')}
        </span>
        <span className="text-[9px] text-gray-600 mt-0.5 font-mono truncate">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>
      </div>

      <div
        className="flex-1 relative h-1.5 rounded-full overflow-hidden bg-white/10 mx-1 cursor-pointer min-w-0"
        onClick={handleProgressClick}
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-all duration-100"
          style={{ backgroundColor: catColor, width: `${progress}%` }}
        />
        {isPlaying && (
          <motion.div
            className="absolute inset-y-0 rounded-full opacity-40"
            style={{
              left: `${Math.max(progress - 8, 0)}%`,
              width: '8%',
              backgroundColor: catColor,
              filter: 'blur(4px)',
            }}
            animate={{ opacity: [0.2, 0.5, 0.2] }}
            transition={{ duration: 0.9, repeat: Infinity }}
          />
        )}
      </div>

      <AnimatePresence>
        {(isPlaying || currentTime > 0) && (
          <motion.button
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={handleStop}
            className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 transition-colors"
          >
            <svg viewBox="0 0 24 24" className="w-2.5 h-2.5 fill-gray-400">
              <rect x="4" y="4" width="16" height="16" rx="2" />
            </svg>
          </motion.button>
        )}
      </AnimatePresence>
    </motion.div>
  );
});
AudioPlayer.displayName = 'AudioPlayer';

// ============================================================================
// MAIN PAGE
// ============================================================================

export default function ArticleDetailPage() {
  const { slug } = useParams();
  const { lang, setLang, toggleLang } = useLanguage();
  const [article, setArticle] = useState<Article | null>(null);
  const [relatedArticles, setRelatedArticles] = useState<RelatedArticle[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  const [mounted, setMounted] = useState(false);
  const [heroY, setHeroY] = useState('0%');
  const [heroOpacity, setHeroOpacity] = useState(1);

  const hasIncrementedView = useRef(false);
  const heroRef = useRef<HTMLDivElement>(null);
  const [enrichmentMode, setEnrichmentMode] = useState(false);

  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    const getUser = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        setUser(session.user);
      }
    };
    getUser();
  }, []);

  useEffect(() => {
    if (!mounted || !heroRef.current) return;
    const handleScroll = () => {
      if (!heroRef.current) return;
      const rect = heroRef.current.getBoundingClientRect();
      const progress = Math.max(0, Math.min(1, Math.abs(rect.top / rect.height)));
      // Note: Le parallax (heroY) ne sera appliqué qu'à l'image floutée en arrière-plan, plus à l'image principale
      setHeroY(`${progress * 30}%`);
      setHeroOpacity(1 - Math.min(progress / 0.6, 1));
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, [mounted]);

  useEffect(() => {
    setMounted(true);
    let rafId: number;
    const handleMouseMove = (e: MouseEvent) => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setMousePos({
          x: (e.clientX / window.innerWidth) - 0.5,
          y: (e.clientY / window.innerHeight) - 0.5,
        });
      });
    };
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => { window.removeEventListener('mousemove', handleMouseMove); if (rafId) cancelAnimationFrame(rafId); };
  }, []);

  useEffect(() => {
    const savedLang = localStorage.getItem('lukeni_lang') as 'fr' | 'en' | null;
    if (savedLang) setLang(savedLang);

    async function fetchArticle() {
      if (!slug) return;
      setIsLoading(true);

      const { data, error } = await supabase
        .from('articles')
        .select(`
    id, title_fr, title_en, content_fr, content_en,
    summary_fr, summary_en, image_url, category_id,
    created_at, slug, view_count, reading_time, wikipedia_url,
    sources, timeline,audio_url,
    categories(id, name_fr, name_en, color)
  `)
        .eq('slug', slug)
        .eq('status', 'published')
        .single();

      if (!error && data) {
        setArticle(data as unknown as Article);

        if (!hasIncrementedView.current) {
          hasIncrementedView.current = true;
          supabase
            .from('articles')
            .update({ view_count: (data.view_count || 0) + 1 })
            .eq('id', data.id)
            .then(() => { });
        }

        const { data: linkedEventIds } = await supabase
          .from('article_events')
          .select('event_id')
          .eq('article_id', data.id);

        if (linkedEventIds && linkedEventIds.length > 0) {
          const eventIds = linkedEventIds.map(l => l.event_id);
          const { data: linkedEvents } = await supabase
            .from('events')
            .select('id, title_fr, title_en, desc_fr, desc_en, year, event_month, event_day, country, importance, categories(id, name_fr, name_en, color)')
            .in('id', eventIds)
            .order('year', { ascending: false });

          if (linkedEvents) {
            (data as any).linked_events = linkedEvents;
          }
        }

        setArticle(data as unknown as Article);

        if (data.category_id) {
          const { data: related } = await supabase
            .from('articles')
            .select('id, title_fr, title_en, image_url, summary_fr, summary_en, slug, categories(id, name_fr, name_en, color)')
            .eq('status', 'published')
            .eq('category_id', data.category_id)
            .neq('id', data.id)
            .limit(3);

          if (related) setRelatedArticles(related as unknown as RelatedArticle[]);
        }
      }

      setIsLoading(false);
    }

    fetchArticle();
  }, [slug]);

  const handleLangToggle = useCallback(() => {
    const newLang = lang === 'fr' ? 'en' : 'fr';
    setLang(newLang);
    localStorage.setItem('lukeni_lang', newLang);
  }, [lang]);

  const catColor = article?.categories?.color || '#D4AF37';
  const title = article ? (lang === 'fr' ? article.title_fr : article.title_en) : '';
  const content = article ? (lang === 'fr' ? article.content_fr : article.content_en) : '';
  const categoryName = article?.categories
    ? (lang === 'fr' ? article.categories.name_fr : article.categories.name_en)
    : '';
  const tocItems = useMemo(() => extractToc(content), [content]);

  if (isLoading) {
    return (
      <AnimatePresence>
        <LoadingScreen lang={lang} />
      </AnimatePresence>
    );
  }

  if (!article) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#020111] via-[#03032B] to-black text-white flex flex-col items-center justify-center gap-6 p-4 w-full">
        <motion.div
          animate={{ rotate: [0, 10, -10, 0] }}
          transition={{ duration: 2, repeat: Infinity }}
        >
          <CaurisIcon className="w-16 h-16 text-gray-700" />
        </motion.div>
        <div className="text-center">
          <p className="text-white font-serif text-xl mb-2">
            {lang === 'fr' ? 'Ce codex est introuvable.' : 'This codex cannot be found.'}
          </p>
          <p className="text-gray-600 text-sm mb-6">
            {lang === 'fr' ? 'Il a peut-être voyagé vers d\'autres étoiles.' : 'It may have traveled to other stars.'}
          </p>
        </div>
        <Link
          href="/encyclopedie"
          className="flex items-center gap-2 text-[#D4AF37] text-sm font-bold hover:underline"
        >
          <ArrowLeft size={14} />
          {lang === 'fr' ? 'Retour aux Archives' : 'Back to Archives'}
        </Link>
      </div>
    );
  }

  return (
    <NotesplitContainer
      itemId={article.slug}
      itemType="article"
      userId={user?.id}
      catColor={catColor}
      lang={lang}
    >
      <ReadingProgress color={catColor} />

      <StarField mousePos={mousePos} />

      <header className="sticky top-[2px] z-50 bg-[#020111]/80 backdrop-blur-xl border-b border-white/[0.06] w-full">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-2.5 grid grid-cols-3 items-center gap-4 w-full">

          {/* Gauche : Retour */}
          <div>
            <Link href="/encyclopedie"
              className="flex items-center gap-1.5 text-gray-500 hover:text-white transition-colors group w-fit">
              <motion.div whileHover={{ x: -3 }} transition={{ type: 'spring', stiffness: 400 }}>
                <ArrowLeft size={16} />
              </motion.div>
              <span className="hidden md:inline text-sm font-medium">
                {lang === 'fr' ? 'Archives' : 'Archives'}
              </span>
            </Link>
          </div>

          {/* Centre : Logo parfaitement centré */}
          <div className="flex justify-center">
            <Link href="/encyclopedie">
              <motion.div
                animate={{ boxShadow: ['0 0 10px rgba(212,175,55,0.2)', '0 0 20px rgba(212,175,55,0.4)', '0 0 10px rgba(212,175,55,0.2)'] }}
                transition={{ duration: 3, repeat: Infinity }}
              >
                <CaurisIcon className="w-6 h-6 text-[#D4AF37]" />
              </motion.div>
            </Link>
          </div>

          {/* Droite : Bouton de traduction uniquement */}
          <div className="flex justify-end">
            <button
              onClick={handleLangToggle}
              className="px-4 py-1.5 text-xs font-bold bg-white/[0.04] border border-white/10 rounded-xl text-gray-400 hover:border-[#D4AF37]/40 hover:text-[#D4AF37] transition-all tracking-wider"
            >
              {lang.toUpperCase()}
            </button>
          </div>

        </div>
      </header>

      {article.image_url && (
        <div ref={heroRef} className="relative w-full overflow-hidden bg-[#020111]">
          {/* Arrière-plan flouté avec effet de profondeur sur toute la section Hero */}
          <img
            src={article.image_url}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-40 blur-3xl scale-125 pointer-events-none"
            style={{
              transform: `translateY(${heroY})`,
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-[#020111] pointer-events-none" />

          {/* Zone dédiée à la photo en entier — aucun titre ni dégradé sombre ne recouvre l'image */}
          <div className="relative z-10 w-full max-w-[1400px] mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-4">
            {/* Barre supérieure : Catégorie à gauche, actions à droite (au-dessus/à côté de l'image, sans la masquer) */}
            <div className="flex items-start justify-between gap-3 mb-3 sm:mb-4">
              {article.categories ? (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                >
                  <span
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold backdrop-blur-md shadow-xl"
                    style={{
                      backgroundColor: `${catColor}30`,
                      color: catColor,
                      border: `1.5px solid ${catColor}60`,
                    }}
                  >
                    <Tag size={10} />
                    {categoryName}
                  </span>
                </motion.div>
              ) : <div />}

              <motion.div
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.25 }}
                className="flex items-center gap-2"
              >
                <ShareButton title={title} lang={lang} />

                <button
                  onClick={() => setEnrichmentMode(!enrichmentMode)}
                  className={`px-3 sm:px-4 py-2 text-xs font-bold rounded-xl backdrop-blur-md transition-all shadow-xl ${enrichmentMode
                      ? 'bg-[#D4AF37] text-black border-2 border-[#D4AF37]'
                      : 'bg-black/45 border-2 border-white/25 text-white hover:border-[#D4AF37]/70'
                    }`}
                  title={lang === 'fr' ? 'Mode dictionnaire — cliquez sur les mots' : 'Dictionary mode — click on words'}
                >
                  Dict
                </button>

                <div className="bg-black/45 backdrop-blur-md rounded-xl p-1.5 border-2 border-white/25 shadow-xl flex items-center">
                  <FavoriteButton itemType="article" itemId={article.id} size={17} />
                </div>
              </motion.div>
            </div>

            {/* Cadre vitrine : image 100% entière, nette et dégagée */}
            <div className="relative w-full flex items-center justify-center rounded-2xl border border-white/10 bg-black/35 backdrop-blur-sm p-3 sm:p-5 shadow-2xl overflow-hidden">
              <img
                src={article.image_url}
                alt={stripFormatting(title)}
                loading="eager"
                className="block w-auto max-w-full max-h-[58vh] md:max-h-[68vh] object-contain rounded-xl"
                style={{ filter: 'drop-shadow(0 15px 30px rgba(0,0,0,0.65))' }}
              />
            </div>

            {/* Titre placé sous l'image dans son propre espace lisible */}
            <div
              style={{ opacity: heroOpacity }}
              className="relative w-full pt-6 sm:pt-8 pb-2"
            >
              <div className="w-full lg:pr-[320px]">
                <div className="flex items-center gap-2 mb-3">
                  <span className="flex items-center gap-1.5 bg-[#D4AF37] px-2.5 py-1 rounded-full shadow-2xl">
                    <CaurisIcon className="w-3 h-3 text-black" />
                    <span className="text-[9px] font-bold text-black tracking-[0.2em] uppercase">Lukeni</span>
                  </span>
                </div>
                <h1
                  className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-serif font-bold text-white leading-tight break-words"
                  style={{
                    textShadow: '0 2px 12px rgba(0,0,0,0.85)'
                  }}
                >
                  {parseInline(title, catColor)}
                </h1>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="relative z-10 w-full max-w-[1400px] mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6 lg:gap-8 w-full min-w-0">

          <div className="min-w-0 w-full">

            {!article.image_url && (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-8 w-full"
              >
                {article.categories && (
                  <span
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold w-fit mb-4"
                    style={{
                      backgroundColor: `${catColor}20`,
                      color: catColor,
                      border: `1px solid ${catColor}30`,
                    }}
                  >
                    <Tag size={10} />
                    {categoryName}
                  </span>
                )}
                {/* Title sans image */}
                <h1 className="text-3xl md:text-5xl font-serif font-bold text-white leading-tight break-words w-full">
                  {parseInline(title, catColor)}
                </h1>
              </motion.div>
            )}

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="flex flex-wrap items-center gap-3 mb-8 pb-6 border-b border-white/[0.06] w-full"
            >
              <span className="flex items-center gap-1.5 text-gray-500 text-xs">
                <Calendar size={11} />
                {new Date(article.created_at).toLocaleDateString(
                  lang === 'fr' ? 'fr-FR' : 'en-US',
                  { year: 'numeric', month: 'long', day: 'numeric' }
                )}
              </span>

              {article.reading_time && (
                <span className="flex items-center gap-1.5 text-gray-500 text-xs">
                  <Clock size={11} />
                  {article.reading_time} min
                </span>
              )}

              {article.view_count !== undefined && (
                <span className="flex items-center gap-1.5 text-gray-500 text-xs">
                  <Eye size={11} />
                  {article.view_count} {lang === 'fr' ? 'lectures' : 'reads'}
                </span>
              )}

              {article.wikipedia_url && (
                <a
                  href={article.wikipedia_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-gray-600 hover:text-gray-300 text-xs transition-colors ml-auto"
                >
                  <Globe size={11} />
                  Wikipedia
                  <ExternalLink size={9} />
                </a>
              )}
            </motion.div>

            {/* ── Audio Player ── */}
            {article.audio_url && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.12 }}
                className="mb-6 w-full"
              >
                <AudioPlayer
                  audioUrl={article.audio_url}
                  lang={lang}
                  catColor={catColor}
                />
              </motion.div>
            )}

            {(lang === 'fr' ? article.summary_fr : article.summary_en) && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 }}
                className="relative mb-8 p-5 rounded-2xl w-full break-words"
                style={{
                  background: `linear-gradient(135deg, ${catColor}08, transparent)`,
                  border: `1px solid ${catColor}15`,
                }}
              >
                <div
                  className="absolute top-0 left-5 right-5 h-px rounded-full"
                  style={{ background: `linear-gradient(90deg, transparent, ${catColor}40, transparent)` }}
                />
                {/* Résumé */}
                <p className="text-gray-300 text-base leading-relaxed italic font-light break-words">
                  {parseInline(lang === 'fr' ? article.summary_fr : article.summary_en, catColor)}
                </p>
              </motion.div>
            )}

            <div className="lg:hidden mb-6 w-full">
              <TableOfContents items={tocItems} lang={lang} catColor={catColor} />
            </div>

            <motion.article
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.5 }}
              className="relative w-full break-words"
            >
              <div
                className="absolute -left-4 sm:-left-6 top-0 bottom-0 w-px hidden md:block"
                style={{
                  background: `linear-gradient(to bottom, ${catColor}40, ${catColor}10, transparent)`,
                }}
              />
              {enrichmentMode ? (
                <EnrichedTextRenderer
                  text={stripFormatting(content)}
                  lang={lang}
                  catColor={catColor}
                  enableDefinitions={true}
                />
              ) : (
                <ContentRenderer text={content} lang={lang} catColor={catColor} />
              )}
            </motion.article>

            {/* ── Chronologie de l'article ── */}
            {article.timeline && article.timeline.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="mt-12 pt-8 border-t border-white/[0.06] w-full"
              >
                <div className="flex items-center gap-3 mb-6">
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent to-white/10" />
                  <span className="text-[10px] font-bold tracking-[0.3em] uppercase text-gray-600 flex items-center gap-2 flex-shrink-0">
                    <Calendar size={11} />
                    {lang === 'fr' ? 'Chronologie' : 'Timeline'}
                  </span>
                  <div className="h-px flex-1 bg-gradient-to-l from-transparent to-white/10" />
                </div>

                <div className="space-y-0 w-full">
                  {article.timeline.map((entry, i) => (
                    <TimelineEntry
                      key={i}
                      entry={entry}
                      lang={lang}
                      catColor={catColor}
                    />
                  ))}
                </div>
              </motion.div>
            )}

            {/* ── Sources & Références ── */}
            {article.sources && article.sources.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="mt-12 pt-8 border-t border-white/[0.06] w-full"
              >
                <div className="flex items-center gap-3 mb-5">
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent to-white/10" />
                  <span className="text-[10px] font-bold tracking-[0.3em] uppercase text-gray-600 flex items-center gap-2 flex-shrink-0">
                    <Link2 size={11} />
                    {lang === 'fr' ? 'Sources & Références' : 'Sources & References'}
                  </span>
                  <div className="h-px flex-1 bg-gradient-to-l from-transparent to-white/10" />
                </div>

                <div className="space-y-2 w-full">
                  {article.sources.map((source, i) => (
                    <motion.a
                      key={i}
                      href={source}
                      target="_blank"
                      rel="noopener noreferrer"
                      initial={{ opacity: 0, x: -10 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: i * 0.05 }}
                      className="flex items-center gap-3 p-3 bg-white/[0.02] border border-white/10 rounded-xl hover:border-[#D4AF37]/40 hover:bg-white/[0.04] transition-all group w-full"
                    >
                      <span
                        className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-mono font-bold text-black"
                        style={{ backgroundColor: catColor }}
                      >
                        {i + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <span className="text-gray-400 text-xs group-hover:text-white transition-colors truncate block">
                          {source}
                        </span>
                        <span className="text-gray-600 text-[10px] font-mono truncate block">
                          {getDomain(source)}
                        </span>
                      </div>
                      <ExternalLink
                        size={12}
                        className="text-gray-600 group-hover:text-[#D4AF37] transition-colors flex-shrink-0"
                      />
                    </motion.a>
                  ))}
                </div>
              </motion.div>
            )}

            {/* ── Événements Liés ── */}
            {article.linked_events && article.linked_events.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="mt-12 pt-8 border-t border-white/[0.06] w-full"
              >
                <div className="flex items-center gap-3 mb-5">
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent to-white/10" />
                  <span className="text-[10px] font-bold tracking-[0.3em] uppercase text-gray-600 flex items-center gap-2 flex-shrink-0">
                    <Flag size={11} />
                    {lang === 'fr' ? 'Événements Liés' : 'Related Events'}
                  </span>
                  <div className="h-px flex-1 bg-gradient-to-l from-transparent to-white/10" />
                </div>
                <div className="space-y-3 w-full">
                  {article.linked_events.map((event) => (
                    <LinkedEventCard key={event.id} event={event} lang={lang} catColor={catColor} />
                  ))}
                </div>
              </motion.div>
            )}

            {/* ── Wikipedia ── */}
            {article.wikipedia_url && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="mt-10 p-5 rounded-2xl border border-white/[0.07] bg-white/[0.02] flex items-center justify-between gap-4 w-full"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2.5 bg-white/5 rounded-xl flex-shrink-0">
                    <Globe size={18} className="text-gray-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-white text-sm font-bold truncate">
                      {lang === 'fr' ? 'Approfondir sur Wikipedia' : 'Go deeper on Wikipedia'}
                    </p>
                    <p className="text-gray-600 text-xs truncate">
                      {lang === 'fr' ? 'Source de référence encyclopédique' : 'Encyclopedic reference source'}
                    </p>
                  </div>
                </div>
                <a
                  href={article.wikipedia_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-shrink-0"
                >
                  <motion.div
                    whileHover={{ scale: 1.05, x: 3 }}
                    className="flex items-center gap-1.5 text-gray-400 hover:text-white text-sm transition-colors"
                  >
                    <ArrowRight size={14} />
                  </motion.div>
                </a>
              </motion.div>
            )}

            {/* ── Articles connexes ── */}
            {relatedArticles.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="mt-12 pt-8 border-t border-white/[0.05] w-full"
              >
                <div className="flex items-center gap-3 mb-5">
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent to-white/10" />
                  <span className="text-[10px] font-bold tracking-[0.3em] uppercase text-gray-600 flex items-center gap-2 flex-shrink-0">
                    <BookOpen size={11} />
                    {lang === 'fr' ? 'Dans les Archives' : 'In the Archives'}
                  </span>
                  <div className="h-px flex-1 bg-gradient-to-l from-transparent to-white/10" />
                </div>
                <div className="space-y-3 w-full">
                  {relatedArticles.map(rel => (
                    <RelatedArticleCard key={rel.id} article={rel} lang={lang} />
                  ))}
                </div>
              </motion.div>
            )}

            {/* ── Bottom nav ── */}
            <div className="mt-12 pt-6 border-t border-white/[0.05] flex items-center justify-between w-full">
              <Link
                href="/encyclopedie"
                className="flex items-center gap-2 text-gray-600 hover:text-[#D4AF37] transition-colors text-sm group"
              >
                <motion.div whileHover={{ x: -3 }} transition={{ type: 'spring', stiffness: 400 }}>
                  <ArrowLeft size={14} />
                </motion.div>
                {lang === 'fr' ? 'Retour aux Archives' : 'Back to Archives'}
              </Link>

              <div className="flex items-center gap-2">
                <ShareButton title={title} lang={lang} />
                <FavoriteButton itemType="article" itemId={article.id} size={15} />
              </div>
            </div>
          </div>

          {/* ── Sidebar ── */}
          <aside className="hidden lg:flex lg:flex-col lg:w-full min-w-0">
            <TableOfContents items={tocItems} lang={lang} catColor={catColor} />

            <motion.div
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 }}
              className="mt-6 bg-white/[0.02] border border-white/[0.06] rounded-2xl p-5 w-full"
            >
              <div className="flex items-center gap-2 mb-4">
                <CaurisIcon className="w-4 h-4 text-[#D4AF37]" />
                <span className="text-[10px] font-bold tracking-[0.25em] uppercase text-gray-500">
                  {lang === 'fr' ? 'À propos' : 'About'}
                </span>
              </div>

              <div className="space-y-3 text-xs w-full">
                {article.categories && (
                  <div className="flex items-center justify-between min-w-0 gap-2">
                    <span className="text-gray-600 flex-shrink-0">{lang === 'fr' ? 'Catégorie' : 'Category'}</span>
                    <span
                      className="px-2 py-0.5 rounded-full font-bold truncate"
                      style={{ backgroundColor: `${catColor}20`, color: catColor }}
                    >
                      {categoryName}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-gray-600 flex-shrink-0">{lang === 'fr' ? 'Publié' : 'Published'}</span>
                  <span className="text-gray-400 truncate">
                    {new Date(article.created_at).toLocaleDateString(
                      lang === 'fr' ? 'fr-FR' : 'en-US',
                      { month: 'short', year: 'numeric' }
                    )}
                  </span>
                </div>

                {article.reading_time && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-600 flex-shrink-0">{lang === 'fr' ? 'Lecture' : 'Reading'}</span>
                    <span className="text-gray-400 flex-shrink-0">{article.reading_time} min</span>
                  </div>
                )}

                {article.view_count !== undefined && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-600 flex-shrink-0">{lang === 'fr' ? 'Lectures' : 'Reads'}</span>
                    <span className="text-gray-400 flex-shrink-0">{article.view_count}</span>
                  </div>
                )}

                {article.sources && article.sources.length > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-600 flex-shrink-0">{lang === 'fr' ? 'Sources' : 'Sources'}</span>
                    <span className="text-gray-400 flex-shrink-0">{article.sources.length}</span>
                  </div>
                )}

                {article.wikipedia_url && (
                  <div className="pt-3 border-t border-white/[0.05] w-full">
                    <a
                      href={article.wikipedia_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 text-gray-600 hover:text-white transition-colors min-w-0"
                    >
                      <Globe size={11} className="flex-shrink-0" />
                      <span className="truncate">Wikipedia</span>
                      <ExternalLink size={9} className="ml-auto flex-shrink-0" />
                    </a>
                  </div>
                )}
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.4 }}
              className="mt-4 bg-white/[0.02] border border-white/[0.06] rounded-2xl p-4 w-full"
            >
              <p className="text-[10px] font-bold tracking-[0.25em] uppercase text-gray-600 mb-3">
                {lang === 'fr' ? 'Langue' : 'Language'}
              </p>
              <div className="flex gap-2 w-full">
                {(['fr', 'en'] as const).map(l => (
                  <button
                    key={l}
                    onClick={() => {
                      setLang(l);
                      localStorage.setItem('lukeni_lang', l);
                    }}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all min-w-0 truncate px-1 ${lang === l
                      ? 'text-black'
                      : 'bg-white/5 text-gray-500 hover:text-gray-300'
                      }`}
                    style={lang === l ? { backgroundColor: catColor } : {}}
                  >
                    {l === 'fr' ? '🇫🇷 Français' : '🇬🇧 English'}
                  </button>
                ))}
              </div>
            </motion.div>
          </aside>
        </div>
      </div>

      <AnimatePresence>
        <ScrollToTop catColor={catColor} />
      </AnimatePresence>
    </NotesplitContainer>
  );
}