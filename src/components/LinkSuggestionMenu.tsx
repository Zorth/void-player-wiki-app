'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Hash, Plus } from 'lucide-react';

export interface SuggestionOption {
  kind: 'note' | 'heading' | 'stub';
  /** Link target, without brackets */
  target: string;
  label: string;
  /** Display text to use, e.g. a matched alias */
  alias?: string;
  detail?: string;
}

const MENU_WIDTH = 340;
const MIRRORED_STYLES = [
  'boxSizing', 'width', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'fontStyle', 'fontVariant', 'fontWeight',
  'fontSize', 'lineHeight', 'fontFamily', 'textTransform', 'textIndent', 'letterSpacing', 'wordSpacing', 'tabSize',
] as const;

/** Viewport position of a character in a textarea, measured with an off-screen copy. */
function getCaretPosition(ta: HTMLTextAreaElement, index: number) {
  const style = window.getComputedStyle(ta);
  const mirror = document.createElement('div');
  MIRRORED_STYLES.forEach(prop => {
    mirror.style[prop] = style[prop];
  });
  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.overflowWrap = 'break-word';
  mirror.style.overflow = 'hidden';
  // Match the wrap width when the textarea shows a scrollbar
  const borders = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
  mirror.style.width = `${ta.clientWidth + borders}px`;
  mirror.textContent = ta.value.slice(0, index);
  const marker = document.createElement('span');
  marker.textContent = ta.value.slice(index, index + 1) || '.';
  mirror.appendChild(marker);
  document.body.appendChild(mirror);

  const rect = ta.getBoundingClientRect();
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
  const offsetTop = Math.min(Math.max(marker.offsetTop - ta.scrollTop, 0), ta.clientHeight - lineHeight);
  const position = {
    top: rect.top + offsetTop,
    left: rect.left + marker.offsetLeft - ta.scrollLeft,
    lineHeight,
  };
  document.body.removeChild(mirror);
  return position;
}

export default function LinkSuggestionMenu({
  textarea,
  anchorIndex,
  mode,
  options,
  selectedIndex,
  onApply,
  onHover,
}: {
  textarea: HTMLTextAreaElement | null;
  anchorIndex: number;
  mode: 'note' | 'heading' | 'quick';
  options: SuggestionOption[];
  selectedIndex: number;
  onApply: (option: SuggestionOption) => void;
  onHover: (index: number) => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties>({ visibility: 'hidden' });
  const [viewportTick, setViewportTick] = useState(0);

  useEffect(() => {
    const update = () => setViewportTick(t => t + 1);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  useLayoutEffect(() => {
    if (!textarea || !menuRef.current) return;
    const caret = getCaretPosition(textarea, anchorIndex);
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const viewportWidth = document.documentElement.clientWidth;
    const width = Math.min(MENU_WIDTH, viewportWidth - 16);
    const height = menuRef.current.offsetHeight;
    const below = caret.top + caret.lineHeight + 4;
    const fitsBelow = below + height <= viewportHeight - 8;
    const next = {
      width,
      left: Math.max(8, Math.min(caret.left, viewportWidth - width - 8)),
      top: fitsBelow || caret.top - height - 4 < 8 ? below : caret.top - height - 4,
    };
    setStyle(prev => (prev.top === next.top && prev.left === next.left && prev.width === next.width ? prev : next));
  }, [textarea, anchorIndex, options, viewportTick]);

  useEffect(() => {
    const list = listRef.current;
    const item = list?.children[selectedIndex] as HTMLElement | undefined;
    if (!list || !item) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
    }
  }, [selectedIndex]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={menuRef}
      style={style}
      className="fixed z-[60] bg-obsidian-surface border border-obsidian-purpleBorder rounded-xl shadow-2xl overflow-hidden select-none"
      onMouseDown={e => e.preventDefault()}
    >
      <div ref={listRef} role="listbox" className="relative max-h-60 overflow-y-auto p-1">
        {options.map((option, idx) => {
          const Icon = option.kind === 'stub' ? Plus : option.kind === 'heading' ? Hash : FileText;
          const isSelected = idx === selectedIndex;
          return (
            <button
              key={`${option.kind}-${option.target}-${idx}`}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseMove={() => !isSelected && onHover(idx)}
              onClick={() => onApply(option)}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs cursor-pointer ${
                isSelected ? 'bg-obsidian-purple text-white' : 'text-zinc-300'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${option.kind === 'stub' ? 'text-amber-300' : 'opacity-60'}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{option.label}</span>
                {option.alias && option.kind === 'note' && (
                  <span className="block truncate text-[10px] opacity-60">alias of {option.target}</span>
                )}
              </span>
              {option.detail && <span className="shrink-0 text-[9px] uppercase font-mono opacity-60">{option.detail}</span>}
            </button>
          );
        })}
      </div>
      <div className="px-2.5 py-1.5 border-t border-obsidian-borderSubtle text-[10px] font-mono text-obsidian-textFaint">
        {mode === 'quick' && 'Tab link · Esc dismiss'}
        {mode === 'note' && '↵ / Tab link · # heading · | display text · Esc'}
        {mode === 'heading' && '↵ / Tab link · | display text · Esc'}
      </div>
    </div>,
    document.body
  );
}
