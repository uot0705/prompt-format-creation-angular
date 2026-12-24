import { fireEvent, render, screen, within } from '@testing-library/angular';
import { PromptFormComponent } from './prompt-form.component';
import { PromptFormStore } from './prompt-form.store';

const getMainQuestionTextarea = (container: Element): HTMLTextAreaElement => {
  const element = container.querySelector<HTMLTextAreaElement>('#main-question');
  if (!element) {
    throw new Error('main question textarea not found');
  }
  return element;
};

const getTitleInputs = (container: Element): HTMLInputElement[] =>
  Array.from(container.querySelectorAll<HTMLInputElement>('.title-input'));

const getContentTextareas = (container: Element): HTMLTextAreaElement[] =>
  Array.from(
    container.querySelectorAll<HTMLTextAreaElement>('.field-content-textarea')
  );

const getFieldContainers = (container: Element): HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>('.field'));

const stubDateNow = (): void => {
  let now = 1_700_000_000_000;
  spyOn(Date, 'now').and.callFake(() => {
    now += 1;
    return now;
  });
};

describe('PromptFormComponent', () => {
  it('質問本文の選択範囲にMarkdownを挿入し、既存の完成イメージに反映する', async () => {
    const { container, fixture } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });
    const store = fixture.debugElement.injector.get(PromptFormStore);
    const input = getMainQuestionTextarea(container);
    const markdown = [
      '# 見出し',
      '',
      '本文と *斜体*、[リンク](https://example.com)、`コード`',
      '',
      '> 引用',
      '',
      '- 箇条書き',
      '',
      '1. 番号付き',
      '',
      '```',
      'コードブロック',
      '```',
      '',
      '| 列 |',
      '| --- |',
      '| 値 |',
      '',
      '~~取り消し~~ https://example.org',
      '',
      '- [x] 完了',
    ].join('\n');
    fireEvent.input(input, { target: { value: markdown } });
    const start = markdown.indexOf('本文');
    input.setSelectionRange(start, start + 2);
    const toolbar = screen.getByRole('group', { name: '質問内容のMarkdown書式' });
    fireEvent.click(within(toolbar).getByRole('button', { name: '太字' }));
    await fixture.whenStable();
    expect(store.mainQuestion()).toBe(markdown.replace('本文', '**本文**'));
    expect(input.value.slice(input.selectionStart, input.selectionEnd)).toBe('本文');

    fireEvent.click(screen.getByRole('button', { name: '完成イメージ' }));
    const preview = container.querySelector('#main-question-output')!;
    expect(preview.querySelector('h1')?.textContent).toBe('見出し');
    expect(preview.querySelector('strong')?.textContent).toBe('本文');
    expect(preview.querySelector('em')?.textContent).toBe('斜体');
    expect(preview.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
    expect(preview.querySelector('blockquote')?.textContent?.trim()).toBe('引用');
    expect(preview.querySelector('p code')?.textContent).toBe('コード');
    expect(preview.querySelector('pre code')?.textContent).toBe('コードブロック\n');
    expect(preview.querySelector('ul li')?.textContent).toBe('箇条書き');
    expect(preview.querySelector('ol li')?.textContent).toBe('番号付き');
    expect(preview.querySelector('table td')?.textContent).toBe('値');
    expect(preview.querySelector('del')?.textContent).toBe('取り消し');
    expect(preview.querySelector('a[href="https://example.org"]')?.textContent).toBe('https://example.org');
    expect(preview.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('質問本文の箇条書きを続け、空の項目で通常入力に戻る', async () => {
    const { container, fixture } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });
    const store = fixture.debugElement.injector.get(PromptFormStore);
    const input = getMainQuestionTextarea(container);
    fireEvent.input(input, { target: { value: '- 項目\n後続行' } });
    input.setSelectionRange(4, 4);

    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeFalse();
    expect(input.value).toBe('- 項目\n- \n後続行');
    expect(input.selectionStart).toBe(7);
    expect(store.mainQuestion()).toBe(input.value);

    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeFalse();
    expect(input.value).toBe('- 項目\n\n後続行');
    expect(input.selectionStart).toBe(5);
    expect(store.mainQuestion()).toBe(input.value);
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeTrue();
  });

  it('箇条書きでTabを押すと項目がインデントされ、Shift+Tabで戻る', async () => {
    const { container } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });
    const input = getMainQuestionTextarea(container);
    fireEvent.input(input, { target: { value: '- 一つ目\n- 二つ目\n- 三つ目' } });
    input.setSelectionRange(9, 9);

    expect(fireEvent.keyDown(input, { key: 'Tab' })).toBeFalse();
    expect(input.value).toBe('- 一つ目\n  - 二つ目\n- 三つ目');
    expect(input.selectionStart).toBe(11);

    expect(fireEvent.keyDown(input, { key: 'Tab', shiftKey: true })).toBeFalse();
    expect(input.value).toBe('- 一つ目\n- 二つ目\n- 三つ目');
    expect(input.selectionStart).toBe(9);

    expect(fireEvent.keyDown(input, { key: 'Tab' })).toBeFalse();
    fireEvent.click(screen.getByRole('button', { name: '完成イメージ' }));
    const preview = container.querySelector('#main-question-output')!;
    expect(preview.querySelector('ul ul li')?.textContent).toBe('二つ目');
  });

  it('リスト以外の行とインデントのない項目ではTabの通常動作を妨げない', async () => {
    const { container } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });
    const input = getMainQuestionTextarea(container);
    fireEvent.input(input, { target: { value: 'ただの文\n- 項目' } });
    input.setSelectionRange(3, 3);
    expect(fireEvent.keyDown(input, { key: 'Tab' })).toBeTrue();
    expect(input.value).toBe('ただの文\n- 項目');

    input.setSelectionRange(8, 8);
    expect(fireEvent.keyDown(input, { key: 'Tab', shiftKey: true })).toBeTrue();
    expect(input.value).toBe('ただの文\n- 項目');
  });

  it('日本語IMEの変換確定Enterでは箇条書きを操作しない', async () => {
    const { container } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });
    const input = getMainQuestionTextarea(container);
    fireEvent.input(input, { target: { value: '- 項目' } });
    input.setSelectionRange(4, 4);

    fireEvent.compositionStart(input);
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeTrue();
    fireEvent.compositionEnd(input, { data: '項目' });
    expect(fireEvent.keyDown(input, { key: 'Enter', isComposing: true })).toBeTrue();
    expect(fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })).toBeTrue();
    expect(input.value).toBe('- 項目');

    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeFalse();
    expect(input.value).toBe('- 項目\n- ');
  });

  for (const scenario of ['メイン', '既存', '新規追加'] as const) {
    it(`${scenario}の本文で番号付きリストを継続・終了し、本文を保持して形式を切り替える`, async () => {
      const { container, fixture } = await render(PromptFormComponent, {
        providers: [PromptFormStore],
      });
      const store = fixture.debugElement.injector.get(PromptFormStore);
      store.setFields([{ id: 9, title: '既存', content: '', expanded: true }]);
      fixture.detectChanges();
      if (scenario === '新規追加') {
        fireEvent.click(screen.getByRole('button', { name: 'フィールドを追加' }));
      }

      const index = scenario === '既存' ? 0 : 1;
      const input = scenario === 'メイン'
        ? getMainQuestionTextarea(container)
        : getContentTextareas(container)[index];
      const toolbar = scenario === 'メイン'
        ? screen.getByRole('group', { name: '質問内容のMarkdown書式' })
        : getFieldContainers(container)[index];
      const numbered = within(toolbar).getByRole('button', { name: '番号付きリスト' });
      const bullet = within(toolbar).getByRole('button', { name: '箇条書き' });

      fireEvent.click(numbered);
      expect(input.value).toBe('1. ');
      expect(input.selectionStart).toBe(3);
      fireEvent.input(input, { target: { value: '1. **最初**' } });
      input.setSelectionRange(input.value.length, input.value.length);
      fireEvent.compositionStart(input);
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeTrue();
      fireEvent.compositionEnd(input, { data: '最初' });
      expect(fireEvent.keyDown(input, { key: 'Enter', isComposing: true })).toBeTrue();
      expect(fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })).toBeTrue();
      expect(input.value).toBe('1. **最初**');

      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeFalse();
      expect(input.value).toBe('1. **最初**\n2. ');
      fireEvent.input(input, { target: { value: input.value + '次' } });
      input.setSelectionRange(input.value.length, input.value.length);
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeFalse();
      expect(input.value).toBe('1. **最初**\n2. 次\n3. ');
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeFalse();
      const markdown = '1. **最初**\n2. 次\n';
      expect(input.value).toBe(markdown);
      expect(input.selectionStart).toBe(markdown.length);
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeTrue();

      input.setSelectionRange(0, markdown.length);
      fireEvent.click(bullet);
      expect(input.value).toBe('- **最初**\n- 次\n');
      fireEvent.click(numbered);
      expect(input.value).toBe(markdown);
      expect(scenario === 'メイン' ? store.mainQuestion() : store.fields()[index].content).toBe(markdown);

      fireEvent.click(screen.getByRole('button', { name: '完成イメージ' }));
      const preview = scenario === 'メイン'
        ? container.querySelector('#main-question-output')!
        : container.querySelectorAll('#fields-output .preview-field')[index];
      expect(Array.from(preview.querySelectorAll('ol li'), item => item.textContent))
        .toEqual(['最初', '次']);
    });
  }

  for (const scenario of ['既存', '新規追加'] as const) {
    it(`${scenario}のフィールドでMarkdown編集・箇条書き・プレビュー・JSON保存が使える`, async () => {
      const { container, fixture } = await render(PromptFormComponent, {
        providers: [PromptFormStore],
      });
      const store = fixture.debugElement.injector.get(PromptFormStore);
      store.setFields([{ id: 9, title: '既存', content: '# 保存済み', expanded: true }]);
      fixture.detectChanges();
      if (scenario === '新規追加') {
        fireEvent.click(screen.getByRole('button', { name: 'フィールドを追加' }));
      }

      const index = scenario === '既存' ? 0 : 1;
      const input = getContentTextareas(container)[index];
      const original = '# 見出し\n\n- 項目';
      fireEvent.input(input, { target: { value: original } });
      input.setSelectionRange(original.length - 2, original.length);
      fireEvent.click(within(getFieldContainers(container)[index]).getByRole('button', { name: '太字' }));
      expect(input.value).toBe('# 見出し\n\n- **項目**');
      expect(input.value.slice(input.selectionStart, input.selectionEnd)).toBe('項目');
      input.setSelectionRange(input.value.length, input.value.length);

      fireEvent.compositionStart(input);
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeTrue();
      fireEvent.compositionEnd(input, { data: '項目' });
      expect(fireEvent.keyDown(input, { key: 'Enter', isComposing: true })).toBeTrue();
      expect(fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })).toBeTrue();
      expect(input.value).toBe('# 見出し\n\n- **項目**');

      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeFalse();
      expect(input.value).toBe('# 見出し\n\n- **項目**\n- ');
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeFalse();
      const markdown = '# 見出し\n\n- **項目**\n';
      expect(input.value).toBe(markdown);
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBeTrue();
      expect(store.fields()[index].content).toBe(markdown);
      expect(store.mainQuestion()).toBe('');
      if (index === 1) {
        expect(store.fields()[0].content).toBe('# 保存済み');
      }

      fireEvent.click(screen.getByRole('button', { name: '完成イメージ' }));
      const preview = container.querySelectorAll('#fields-output .preview-field')[index];
      expect(preview.querySelector('h1')?.textContent).toBe('見出し');
      expect(preview.querySelector('ul li strong')?.textContent).toBe('項目');
      fireEvent.click(screen.getByRole('button', { name: '完成イメージを閉じる' }));

      const createObjectURL = spyOn(URL, 'createObjectURL').and.returnValue('blob:test');
      spyOn(HTMLAnchorElement.prototype, 'click');
      fireEvent.click(screen.getByRole('button', { name: 'インポートとエクスポート' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'エクスポート' }));
      const exported = createObjectURL.calls.mostRecent().args[0] as Blob;
      expect(JSON.parse(await exported.text()).payload.fields[index].content).toBe(markdown);
    });
  }

  it('エラー相談プリセットで質問とフィールドが置き換わる', async () => {
    stubDateNow();
    const { container, fixture } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });

    const errorPreset = screen.getByRole('button', {
      name: 'エラー相談',
    }) as HTMLButtonElement;
    fireEvent.click(errorPreset);
    fixture.detectChanges();
    await fixture.whenStable();

    const mainQuestion = getMainQuestionTextarea(container);
    expect(mainQuestion.value).toBe('以下のエラー内容を解決してください');
    expect(errorPreset.getAttribute('aria-pressed')).toBe('true');

    const titleInputs = getTitleInputs(container);
    expect(titleInputs.length).toBe(2);
    expect(titleInputs[0].value).toBe('エラー内容');
    expect(titleInputs[1].value).toBe('出力内容');

    const contentTextareas = getContentTextareas(container);
    expect(contentTextareas[1].value).toContain('エラーの概要');
  });

  it('フィールドを追加すると行が増える', async () => {
    stubDateNow();
    const { container, fixture } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });

    const addButton = screen.getByRole('button', {
      name: 'フィールドを追加',
    });
    fireEvent.click(addButton);
    fixture.detectChanges();

    expect(getFieldContainers(container).length).toBe(2);
  });

  it('先頭と末尾への追加で既存の内容と順序を保持する', async () => {
    const { container, fixture } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });
    const store = fixture.debugElement.injector.get(PromptFormStore);
    store.setFields([{ id: 9, title: '既存', content: '保持する本文', expanded: true }]);
    fixture.detectChanges();

    fireEvent.click(screen.getByRole('button', { name: '先頭に追加' }));
    fireEvent.click(screen.getByRole('button', { name: 'フィールドを追加' }));
    fixture.detectChanges();
    expect(getTitleInputs(container).map(input => input.value)).toEqual(['', '既存']);
    expect(store.fields()[1].content).toBe('保持する本文');

    fireEvent.click(screen.getByRole('button', { name: '末尾に追加' }));
    fireEvent.click(screen.getByRole('button', { name: 'フィールドを追加' }));
    fixture.detectChanges();
    expect(getTitleInputs(container).map(input => input.value)).toEqual(['', '既存', '']);
    expect(new Set(store.fields().map(field => field.id)).size).toBe(3);
  });

  it('大型編集モーダルのボタンと表示領域は存在しない', async () => {
    const { container } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });

    expect(screen.queryByLabelText('フォームを編集')).toBeNull();
    expect(container.querySelector('.modal-backdrop')).toBeNull();
    expect(container.textContent).not.toContain('フォーム編集');
  });

  it('フィールドを折りたたむと内容が非表示になる', async () => {
    const { container, fixture } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });

    const toggleButton = container.querySelector<HTMLButtonElement>(
      '.field .toggle-btn'
    );
    if (!toggleButton) {
      throw new Error('toggle button not found');
    }
    expect(
      getFieldContainers(container)[0].querySelector('.field-content')
    ).not.toBeNull();
    fireEvent.click(toggleButton);
    fixture.detectChanges();
    const firstField = getFieldContainers(container)[0];
    expect(firstField.querySelector('.field-content')).toBeNull();
    expect(toggleButton.getAttribute('aria-expanded')).toBe('false');
  });

  it('フィールドを削除すると行が減る', async () => {
    const { container, fixture } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });

    const deleteButton = container.querySelector<HTMLButtonElement>(
      '.field .delete-btn'
    );
    if (!deleteButton) {
      throw new Error('delete button not found');
    }
    fireEvent.click(deleteButton);
    fixture.detectChanges();
    expect(getFieldContainers(container).length).toBe(0);
  });

  it('上下ボタンでフィールドの順序が入れ替わる', async () => {
    stubDateNow();
    const { container, fixture } = await render(PromptFormComponent, {
      providers: [PromptFormStore],
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'フィールドを追加' })
    );
    fixture.detectChanges();

    const titleInputs = getTitleInputs(container);
    fireEvent.input(titleInputs[0], { target: { value: 'First' } });
    fireEvent.input(titleInputs[1], { target: { value: 'Second' } });

    let moveDownButtons = screen.getAllByRole('button', {
      name: '1つ下へ移動',
    });
    fireEvent.click(moveDownButtons[0]);
    fixture.detectChanges();

    const titlesAfterDown = getTitleInputs(container).map((input) => input.value);
    expect(titlesAfterDown).toEqual(['Second', 'First']);

    const moveUpButtons = screen.getAllByRole('button', {
      name: '1つ上へ移動',
    });
    fireEvent.click(moveUpButtons[1]);
    fixture.detectChanges();

    const titlesAfterUp = getTitleInputs(container).map((input) => input.value);
    expect(titlesAfterUp).toEqual(['First', 'Second']);
  });
});
