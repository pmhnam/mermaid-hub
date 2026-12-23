<script lang="ts">
  import { sourcePosition } from '$/util/sourcePosition';
  import { publishSourceCursor } from '$/util/canvasEvents';
  import type { EditorProps, SourceRange } from '$/types';
  import { validatedState } from '$/util/state.svelte';
  import { json, jsonLanguage } from '@codemirror/lang-json';
  import { markdown } from '@codemirror/lang-markdown';
  import { yamlFrontmatter } from '@codemirror/lang-yaml';
  import { language } from '@codemirror/language';
  import {
    Compartment,
    EditorSelection,
    EditorState,
    Transaction,
    type Text
  } from '@codemirror/state';
  import { EditorView } from '@codemirror/view';
  import { vsCodeDark } from '@fsegurai/codemirror-theme-vscode-dark';
  import { vsCodeLight } from '@fsegurai/codemirror-theme-vscode-light';
  import { basicSetup } from 'codemirror';
  import { mode } from 'mode-watcher';
  import { onMount } from 'svelte';
  import { yCollab } from 'y-codemirror.next';

  let editorView: EditorView | undefined;
  let editorReady = $state(false);
  let handledSelectionId = -1;
  let handledInsertionId = -1;
  let editorContainer: HTMLDivElement;
  // Deliberately not $state: the sync effect below both reads and writes it,
  // so a reactive currentText would make every keystroke re-run the effect
  // against the not-yet-revalidated state and revert the user's input.
  let currentText = '';
  const themeCompartment = new Compartment();
  const languageCompartment = new Compartment();
  const collaborationCompartment = new Compartment();
  const readOnlyCompartment = new Compartment();

  const { onUpdate, collaboration, insertionRequest, selectionRequest }: EditorProps = $props();

  /** CodeMirror counts every line break as one character, whatever the code uses. */
  const toEditorOffset = (document: Text, source: string, offset: number): number => {
    const position = sourcePosition(source, offset);
    const line = document.line(Math.min(position.lineNumber, document.lines));
    return Math.min(line.from + position.column - 1, line.to);
  };
  const select = (view: EditorView, source: string, range: SourceRange): void => {
    const end = toEditorOffset(view.state.doc, source, range.end);
    const start = Math.min(toEditorOffset(view.state.doc, source, range.start), end);
    view.dispatch({
      effects: EditorView.scrollIntoView(EditorSelection.range(start, end), { y: 'center' }),
      selection: { anchor: start, head: end }
    });
    view.focus();
  };

  $effect(() => {
    editorView?.dispatch({
      effects: themeCompartment.reconfigure(mode.current === 'dark' ? vsCodeDark : vsCodeLight)
    });
  });

  onMount(() => {
    editorView = new EditorView({
      state: EditorState.create({
        doc: currentText,
        extensions: [
          basicSetup,
          collaborationCompartment.of([]),
          languageCompartment.of([]),
          readOnlyCompartment.of([
            EditorState.readOnly.of(collaboration?.readOnly ?? false),
            EditorView.editable.of(!(collaboration?.readOnly ?? false))
          ]),
          themeCompartment.of([]),
          EditorView.updateListener.of((update) => {
            if (
              update.selectionSet &&
              update.view.hasFocus &&
              validatedState.current.editorMode === 'code'
            ) {
              const head = update.state.selection.main.head;
              const line = update.state.doc.lineAt(head);
              publishSourceCursor({
                code: update.state.doc.toString(),
                column: head - line.from + 1,
                lineNumber: line.number
              });
            }
            if (update.docChanged) {
              const newText = update.state.doc.toString();
              if (currentText === newText) {
                return;
              }
              currentText = newText;
              onUpdate(newText);
            }
          }),
          EditorView.theme({
            '&.cm-focused': {
              outline: 'none'
            },
            '&.cm-editor': {
              height: '100%'
            },
            '&.cm-scroller': {
              overflow: 'auto'
            }
          })
        ]
      }),
      parent: editorContainer
    });
    editorReady = true;

    return () => {
      editorView?.destroy();
    };
  });

  $effect(() => {
    const { editorMode, code, mermaid } = validatedState.current;
    const text = editorMode === 'code' ? code : mermaid;
    if (!editorReady || !editorView) {
      return;
    }
    if (!collaboration) {
      currentText = text.replaceAll(/\r\n?/g, '\n');
      // Config/layout updates must not replace identical content and reset the selection.
      if (editorView.state.doc.toString() !== currentText) {
        editorView.dispatch({
          changes: {
            from: 0,
            to: editorView.state.doc.length,
            insert: currentText
          }
        });
      }
    }
    const stateLanguage = editorView.state.facet(language);
    const isStateJson = stateLanguage === jsonLanguage;
    const isCodeJson = editorMode === 'config';
    if (stateLanguage && isStateJson === isCodeJson) {
      return;
    }
    if (collaboration) {
      // The binding only follows changes, so the editor has to start with the shared text.
      const shared = (isCodeJson ? collaboration.config : collaboration.code).toString();
      editorView.dispatch({ effects: collaborationCompartment.reconfigure([]) });
      currentText = shared;
      editorView.dispatch({
        annotations: Transaction.addToHistory.of(false),
        changes: { from: 0, insert: shared, to: editorView.state.doc.length }
      });
    }
    editorView.dispatch({
      effects: [
        languageCompartment.reconfigure(
          isCodeJson ? json() : yamlFrontmatter({ content: markdown() })
        ),
        collaborationCompartment.reconfigure(
          collaboration
            ? yCollab(
                isCodeJson ? collaboration.config : collaboration.code,
                collaboration.awareness
              )
            : []
        ),
        readOnlyCompartment.reconfigure([
          EditorState.readOnly.of(collaboration?.readOnly ?? false),
          EditorView.editable.of(!(collaboration?.readOnly ?? false))
        ])
      ]
    });
  });

  $effect(() => {
    const request = selectionRequest;
    if (
      !request ||
      request.id === handledSelectionId ||
      validatedState.current.editorMode !== 'code' ||
      !editorReady ||
      !editorView
    ) {
      return;
    }
    select(editorView, request.sourceCode ?? validatedState.current.code, request);
    handledSelectionId = request.id;
  });

  $effect(() => {
    const request = insertionRequest;
    if (!request || request.id === handledInsertionId || !editorReady || !editorView) return;
    handledInsertionId = request.id;
    if (collaboration?.readOnly || validatedState.current.editorMode !== 'code') return;
    const { end, select: selected, sourceCode, start, text } = request;
    const document = editorView.state.doc;
    editorView.dispatch({
      changes: {
        from: toEditorOffset(document, sourceCode, start),
        insert: text.replaceAll('\r\n', '\n'),
        to: toEditorOffset(document, sourceCode, end)
      },
      userEvent: 'input.paste'
    });
    select(editorView, sourceCode.slice(0, start) + text + sourceCode.slice(end), selected);
  });
</script>

<div bind:this={editorContainer} class="size-full"></div>
