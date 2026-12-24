import { Directive, ElementRef, inject } from '@angular/core';

export const MARKDOWN_ACTIONS = [
  { label: '見出し', prefix: '## ', line: true },
  { label: '太字', prefix: '**', suffix: '**' },
  { label: '斜体', prefix: '*', suffix: '*' },
  { label: 'リンク', prefix: '[', suffix: '](https://)' },
  { label: '引用', prefix: '> ', line: true },
  { label: 'コード', prefix: '`', suffix: '`' },
  { label: 'コードブロック', prefix: '```\n', suffix: '\n```', line: true, block: true },
  { label: '箇条書き', list: 'bullet' },
  { label: '番号付きリスト', list: 'ordered' },
] as const;

const LIST_ITEM = /^([ \t]*)([-+*]|(\d+)([.)]))([ \t]|$)/;

type MarkdownAction = (typeof MARKDOWN_ACTIONS)[number];

@Directive({
  selector: 'textarea[appMarkdownEditor]',
  exportAs: 'markdownEditor',
  host: {
    '(compositionstart)': 'composing = true',
    '(compositionend)': 'composing = false',
    '(keydown)': 'handleKeydown($event)',
  },
})
export class MarkdownEditorDirective {
  private readonly element = inject<ElementRef<HTMLTextAreaElement>>(ElementRef);
  protected composing = false;

  applyMarkdown(action: MarkdownAction): void {
    if (this.composing) return;

    const textarea = this.element.nativeElement;
    if ('list' in action) {
      this.applyList(textarea, action.list);
      return;
    }

    const { value, selectionStart, selectionEnd } = textarea;
    const start = 'line' in action && selectionStart > 0
      ? value.lastIndexOf('\n', selectionStart - 1) + 1
      : selectionStart;
    const nextBreak = 'block' in action ? value.indexOf('\n', selectionEnd) : selectionEnd;
    const end = nextBreak === -1 ? value.length : nextBreak;
    const selected = value.slice(start, end);
    const suffix = 'suffix' in action ? action.suffix : '';
    const prefix = action.prefix;

    textarea.focus({ preventScroll: true });
    textarea.setRangeText(prefix + selected + suffix, start, end);
    textarea.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private applyList(textarea: HTMLTextAreaElement, list: 'bullet' | 'ordered'): void {
    const { value, selectionStart, selectionEnd } = textarea;
    const start = selectionStart === 0 ? 0 : value.lastIndexOf('\n', selectionStart - 1) + 1;
    // 選択範囲が次の行頭で終わる場合、その行は書式変更に含めない。
    const lastSelected = Math.max(selectionStart, selectionEnd - 1);
    const nextBreak = value.indexOf('\n', lastSelected);
    const end = nextBreak === -1 ? value.length : nextBreak;
    const lines = value.slice(start, end).split('\n');

    const converted = lines.map((line, index) => {
      const item = LIST_ITEM.exec(line);
      const indent = item?.[1] ?? /^[ \t]*/.exec(line)![0];
      const oldPrefixLength = item?.[0].length ?? indent.length;
      const marker = list === 'ordered' ? `${index + 1}.` : '-';
      const prefix = indent + marker + (item?.[5] || ' ');
      return { text: prefix + line.slice(oldPrefixLength), prefix, oldPrefixLength };
    });

    const first = converted[0];
    const last = converted[converted.length - 1];
    const newStart = start + first.prefix.length +
      Math.max(0, selectionStart - start - first.oldPrefixLength);
    const replacement = converted.map(line => line.text).join('\n');
    const lastLineStart = end - lines[lines.length - 1].length;
    const newEnd = start + replacement.length - last.text.length + last.prefix.length +
      Math.max(0, selectionEnd - lastLineStart - last.oldPrefixLength);

    textarea.focus({ preventScroll: true });
    textarea.setRangeText(replacement, start, end);
    textarea.setSelectionRange(newStart, newEnd);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  protected handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab') {
      this.handleTabKey(event);
      return;
    }

    // 229 は変換確定時に isComposing が false になるブラウザ向け。
    if (
      event.key !== 'Enter' || event.defaultPrevented ||
      this.composing || event.isComposing || event.keyCode === 229 ||
      event.shiftKey || event.ctrlKey || event.altKey || event.metaKey
    ) return;

    const textarea = this.element.nativeElement;
    const { value, selectionStart: caret, selectionEnd } = textarea;
    if (caret !== selectionEnd || caret === 0) return;

    const lineStart = value.lastIndexOf('\n', caret - 1) + 1;
    const nextBreak = value.indexOf('\n', caret);
    const lineEnd = nextBreak === -1 ? value.length : nextBreak;
    const line = value.slice(lineStart, lineEnd);
    const item = LIST_ITEM.exec(line);
    if (!item || caret < lineStart + item[0].length) return;

    const [, indent, marker, number, delimiter] = item;
    event.preventDefault();
    if (line.slice(item[0].length).trim()) {
      const nextMarker = number === undefined ? marker : `${Number(number) + 1}${delimiter}`;
      textarea.setRangeText(`\n${indent}${nextMarker} `, caret, caret, 'end');
    } else {
      textarea.setRangeText('', lineStart, lineEnd, 'end');
    }
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // Tabでリスト項目を半角スペース2つ分インデントし、Shift+Tabで戻す。
  // 2スペースはMarkdown（CommonMark/GitHub）で箇条書きの入れ子の標準幅。
  // リスト項目がない行ではTabの通常動作（フォーカス移動）を妨げない。
  private handleTabKey(event: KeyboardEvent): void {
    if (
      event.defaultPrevented || this.composing || event.isComposing ||
      event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey
    ) return;

    const textarea = this.element.nativeElement;
    const { value, selectionStart, selectionEnd } = textarea;
    const start = selectionStart === 0 ? 0 : value.lastIndexOf('\n', selectionStart - 1) + 1;
    const lastSelected = Math.max(selectionStart, selectionEnd - 1);
    const nextBreak = value.indexOf('\n', lastSelected);
    const end = nextBreak === -1 ? value.length : nextBreak;
    const lines = value.slice(start, end).split('\n');
    if (!lines.some(line => LIST_ITEM.test(line))) return;

    const INDENT = '  ';
    const converted = lines.map(line => {
      const item = LIST_ITEM.exec(line);
      if (!item) return { text: line, delta: 0 };
      if (!event.shiftKey) return { text: INDENT + line, delta: INDENT.length };
      const indent = item[1];
      const removed = indent.startsWith('\t') ? 1 : Math.min(indent.length, INDENT.length);
      return { text: line.slice(removed), delta: -removed };
    });
    if (converted.every(line => line.delta === 0)) return;

    event.preventDefault();
    const replacement = converted.map(line => line.text).join('\n');
    const newStart = start + Math.max(0, selectionStart - start + converted[0].delta);
    const lastIndex = lines.length - 1;
    const lastLineStart = end - lines[lastIndex].length;
    const newEnd = start + replacement.length - converted[lastIndex].text.length +
      Math.max(0, selectionEnd - lastLineStart + converted[lastIndex].delta);

    textarea.focus({ preventScroll: true });
    textarea.setRangeText(replacement, start, end);
    textarea.setSelectionRange(newStart, newEnd);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
