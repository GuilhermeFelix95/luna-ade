<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
  import {
    bracketMatching,
    HighlightStyle,
    indentOnInput,
    LanguageDescription,
    syntaxHighlighting,
  } from '@codemirror/language';
  import { languages } from '@codemirror/language-data';
  import { Compartment, EditorState } from '@codemirror/state';
  import { drawSelection, EditorView, keymap, lineNumbers } from '@codemirror/view';
  import { tags } from '@lezer/highlight';
  import { texts } from '../texts.ts';

  // The parent recreates this component for each file. Loaded only when one is
  // edited: CodeMirror stays out of the start of the app.
  let { value, path, onchange }: { value: string; path: string; onchange: (text: string) => void } =
    $props();

  let host: HTMLDivElement;
  let view = $state.raw<EditorView>();

  const colors = HighlightStyle.define([
    { tag: [tags.keyword, tags.tagName, tags.link], color: 'var(--accent)' },
    { tag: [tags.string, tags.attributeValue, tags.inserted], color: 'var(--add)' },
    { tag: [tags.number, tags.bool, tags.typeName, tags.className], color: 'var(--moon)' },
    { tag: [tags.comment, tags.meta], color: 'var(--muted)', fontStyle: 'italic' },
    { tag: [tags.invalid, tags.deleted], color: 'var(--error)' },
    { tag: tags.heading, fontWeight: '700' },
    { tag: tags.strong, fontWeight: '700' },
    { tag: tags.emphasis, fontStyle: 'italic' },
  ]);

  const theme = EditorView.theme({
    '&': { height: '100%', fontSize: '12px', backgroundColor: 'var(--canvas)' },
    '&.cm-focused': { outline: '1px solid var(--accent)' },
    '.cm-scroller': {
      fontFamily: "ui-monospace, 'JetBrains Mono', 'DejaVu Sans Mono', monospace",
      lineHeight: '1.6',
    },
    '.cm-content': { caretColor: 'var(--text)' },
    '.cm-cursor': { borderLeftColor: 'var(--text)' },
    '.cm-gutters': { backgroundColor: 'var(--canvas)', color: 'var(--muted)', border: 'none' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: 'var(--line)',
    },
  });

  onMount(() => {
    const language = new Compartment();
    const text = untrack(() => value);
    const editor = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: text,
        extensions: [
          // Saved with the line breaks it came with.
          text.includes('\r\n') ? EditorState.lineSeparator.of('\r\n') : [],
          lineNumbers(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          syntaxHighlighting(colors),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          language.of([]),
          theme,
          EditorView.contentAttributes.of({ 'aria-label': texts.fileContent }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onchange(update.state.sliceDoc());
          }),
        ],
      }),
    });
    view = editor;
    const known = LanguageDescription.matchFilename(languages, path.split('/').pop()!);
    // Without its language the file is shown plain: a failure is silent.
    void known?.load().then(
      (support) =>
        editor.dom.isConnected && editor.dispatch({ effects: language.reconfigure(support) }),
      () => {},
    );
    return () => editor.destroy();
  });

  // The file was read again from the disk.
  $effect(() => {
    if (!view || view.state.sliceDoc() === value) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  });
</script>

<div class="editor" bind:this={host}></div>

<style>
  .editor {
    flex: 1;
    min-height: 0;
    overflow: hidden;
    border-radius: 10px;
  }
</style>
