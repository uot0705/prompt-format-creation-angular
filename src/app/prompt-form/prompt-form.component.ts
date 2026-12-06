import { afterNextRender, Component, inject, Injector, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PromptOutputComponent } from '../prompt-output/prompt-output.component';
import { PromptFormStore, type Field, type FieldAddPosition, type PresetType } from './prompt-form.store';

const MARKDOWN_ACTIONS = [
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

@Component({
  selector: 'app-prompt-form',
  standalone: true,
  imports: [FormsModule, PromptOutputComponent],
  templateUrl: './prompt-form.component.html',
  styleUrls: ['./prompt-form.component.scss'],
})
export class PromptFormComponent {
  private readonly formStore = inject(PromptFormStore);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);

  // メイン質問の入力値を共有ストアから参照する。
  protected readonly mainQuestion = this.formStore.mainQuestion;
  // 新規フィールドの追加位置。初期値は従来通り末尾。
  protected readonly addPosition = signal<FieldAddPosition>('bottom');
  // フィールド一覧を共有ストアから参照する。
  protected readonly fields = this.formStore.fields;
  // 選択中のプリセットを共有ストアから参照する。
  protected readonly selectedPreset = this.formStore.selectedPreset;

  protected readonly markdownActions = MARKDOWN_ACTIONS;
  protected composingMainQuestion = false;

  protected applyMarkdown(textarea: HTMLTextAreaElement, action: MarkdownAction): void {
    if (this.composingMainQuestion) return;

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
    this.mainQuestion.set(textarea.value);
  }

  protected handleMainQuestionKeydown(event: KeyboardEvent, textarea: HTMLTextAreaElement): void {
    // 229 は変換確定時に isComposing が false になるブラウザ向け。
    if (
      event.key !== 'Enter' || event.defaultPrevented ||
      this.composingMainQuestion || event.isComposing || event.keyCode === 229 ||
      event.shiftKey || event.ctrlKey || event.altKey || event.metaKey
    ) return;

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
    this.mainQuestion.set(textarea.value);
  }

  // プリセット選択をストアに反映する。
  protected onPresetClick(type: PresetType): void {
    this.formStore.selectPreset(type);
  }

  // 入力イベントから値を取り出してストアへ反映する。
  protected handleFieldChange(
    event: Event,
    fieldId: number,
    fieldType: 'title' | 'content'
  ): void {
    const target = event.target as HTMLInputElement | HTMLTextAreaElement;
    this.formStore.updateField(fieldId, target.value, fieldType);
  }

  // 空のフィールドを追加する。
  protected addField(): void {
    const fieldId = this.formStore.addField('', '', this.addPosition());
    afterNextRender(() => {
      const input = this.document.getElementById(`field-title-${fieldId}`);
      if (!input) return;
      input.focus({ preventScroll: true });
      this.revealField(input);
    }, { injector: this.injector });
  }


  // PCでは右ペインだけを動かし、モバイルではページ内の最小限の移動にする。
  private revealField(input: HTMLElement): void {
    const panel = input.closest<HTMLElement>('.fields-section');
    if (!panel) return;
    if (getComputedStyle(panel).overflowY !== 'auto') {
      input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    const panelRect = panel.getBoundingClientRect();
    const inputRect = input.getBoundingClientRect();
    const toolbarHeight = panel.querySelector('.fields-toolbar')?.getBoundingClientRect().height ?? 0;
    const top = panelRect.top + toolbarHeight + 16;
    const bottom = panelRect.bottom - 16;
    if (inputRect.top < top) panel.scrollTop += inputRect.top - top;
    else if (inputRect.bottom > bottom) panel.scrollTop += inputRect.bottom - bottom;
  }

  // 指定フィールドを削除する。
  protected removeField(field: Field): void {
    this.formStore.removeField(field.id);
  }

  // 指定フィールドの折りたたみ状態を切り替える。
  protected toggleField(field: Field): void {
    this.formStore.toggleField(field.id);
  }

  // 指定フィールドを1つ上に移動する。
  protected moveFieldUp(field: Field): void {
    this.formStore.moveFieldUp(field.id);
  }

  // 指定フィールドを1つ下に移動する。
  protected moveFieldDown(field: Field): void {
    this.formStore.moveFieldDown(field.id);
  }

  // 共通ワードボタンでタイトルを更新する。
  protected setCommonTitleWord(fieldId: number, word: string): void {
    this.formStore.setCommonTitleWord(fieldId, word);
  }

}
