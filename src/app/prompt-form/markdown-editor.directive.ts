import { Directive, ElementRef, inject } from '@angular/core';

export const MARKDOWN_ACTIONS = [
  { label: '見出し', prefix: '## ', line: true },
  { label: '太字', prefix: '**', suffix: '**' },
  { label: '斜体', prefix: '*', suffix: '*' },
  { label: 'リンク', prefix: '[', suffix: '](https://)' },
  { label: '引用', prefix: '> ', line: true },
  { label: 'コード', prefix: '`', suffix: '`' },
  { label: 'コードブロック', prefix: '```\n', suffix: '\n```', line: true, block: true },
  { label: '箇条書き', prefix: '- ', line: true },
  { label: '番号付きリスト', prefix: '1. ', line: true },
] as const;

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

  protected handleKeydown(event: KeyboardEvent): void {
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
    const item = /^([ \t]*- )([^\n]*)$/.exec(value.slice(lineStart, lineEnd));
    if (!item || caret < lineStart + item[1].length) return;

    event.preventDefault();
    if (item[2].trim()) {
      textarea.setRangeText('\n' + item[1], caret, caret, 'end');
    } else {
      textarea.setRangeText('', lineStart, lineEnd, 'end');
    }
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
