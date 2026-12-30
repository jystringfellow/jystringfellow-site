'use client';

import React from 'react';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import {
  bracketMatching,
  ensureSyntaxTree,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import {
  diagnosticCount,
  linter,
  lintGutter,
  lintKeymap,
  openLintPanel,
  type Diagnostic,
} from '@codemirror/lint';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { Annotation, Compartment, EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';

const maxSourceLength = 20_000;
const externalChange = Annotation.define<boolean>();

const editorLayout = EditorView.theme({
  '&': { height: 'clamp(290px, 46vh, 450px)' },
  '.cm-scroller': {
    fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
    fontSize: '14px',
    lineHeight: '1.65',
  },
  '.cm-content, .cm-gutter': { paddingTop: '10px', paddingBottom: '10px' },
  '.cm-line': { padding: '0 10px' },
  '.cm-panels': { fontFamily: 'inherit' },
  '&.cm-focused': { outline: 'none' },
});

function editorTheme(dark: boolean) {
  return [
    EditorView.theme(
      {
        '&': {
          backgroundColor: dark ? '#121923' : '#ffffff',
          color: dark ? '#e4ecf7' : '#202836',
        },
        '.cm-gutters': {
          backgroundColor: dark ? '#161f2c' : '#f4f6fa',
          color: dark ? '#a4b4ca' : '#526078',
          borderColor: dark ? '#2c394b' : '#e1e6ed',
        },
        '.cm-activeLine, .cm-activeLineGutter': {
          backgroundColor: dark ? '#202c3d' : '#eef4fd',
        },
        '.cm-cursor': { borderLeftColor: dark ? '#dceaff' : '#174d9c' },
        '.cm-tooltip, .cm-panels': {
          backgroundColor: dark ? '#1d2736' : '#f4f6fa',
          color: dark ? '#e4ecf7' : '#202836',
          borderColor: dark ? '#455571' : '#cad5e3',
        },
      },
      { dark }
    ),
    syntaxHighlighting(
      HighlightStyle.define([
        {
          tag: [tags.keyword, tags.operatorKeyword, tags.bool, tags.null],
          color: dark ? '#c8a6ff' : '#7138a3',
        },
        {
          tag: [tags.string, tags.regexp],
          color: dark ? '#a3d696' : '#24733c',
        },
        { tag: tags.number, color: dark ? '#ffc289' : '#9a431a' },
        { tag: tags.comment, color: dark ? '#9daec4' : '#52627a' },
        {
          tag: [
            tags.function(tags.variableName),
            tags.function(tags.propertyName),
          ],
          color: dark ? '#98c8ff' : '#225ab1',
        },
      ])
    ),
  ];
}

const syntaxDiagnostics = linter((view) => {
  const tree = ensureSyntaxTree(view.state, view.state.doc.length, 50);
  const diagnostics: Diagnostic[] = [];
  tree?.iterate({
    enter(node) {
      if (!node.type.isError) return;
      const line = view.state.doc.lineAt(node.from).number;
      diagnostics.push({
        from: node.from,
        to: node.to,
        severity: 'error',
        message: `Line ${line}: Incomplete or invalid JavaScript syntax.`,
      });
      return false;
    },
  });
  return diagnostics;
});

type Props = {
  value: string;
  onChange: (code: string) => void;
  onRun: (code: string) => void;
};

export default function AlgoLensCodeEditor({ value, onChange, onRun }: Props) {
  const dark = useTheme().palette.mode === 'dark';
  const shortcutId = React.useId();
  const host = React.useRef<HTMLDivElement | null>(null);
  const viewRef = React.useRef<EditorView | null>(null);
  const [themeConfig] = React.useState(() => new Compartment());
  const [issues, setIssues] = React.useState(0);
  const latest = React.useRef({ value, dark, onChange, onRun });

  React.useLayoutEffect(() => {
    latest.current = { value, dark, onChange, onRun };
  }, [value, dark, onChange, onRun]);

  React.useEffect(() => {
    if (!host.current) return;

    const view = new EditorView({
      doc: latest.current.value,
      parent: host.current,
      extensions: [
        javascript(),
        editorLayout,
        themeConfig.of(editorTheme(latest.current.dark)),
        EditorView.lineWrapping,
        EditorState.tabSize.of(2),
        indentUnit.of('  '),
        lineNumbers(),
        foldGutter(),
        history(),
        drawSelection(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        highlightSelectionMatches(),
        bracketMatching(),
        closeBrackets(),
        indentOnInput(),
        autocompletion(),
        syntaxDiagnostics,
        lintGutter(),
        keymap.of([
          {
            key: 'Mod-Enter',
            run: (editor) => {
              latest.current.onRun(editor.state.doc.toString());
              return true;
            },
          },
          ...closeBracketsKeymap,
          ...completionKeymap,
          ...searchKeymap,
          ...foldKeymap,
          ...historyKeymap,
          ...lintKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        EditorView.domEventObservers({
          keydown(event, view) {
            // Keep the focus escape available when Escape also closes an editor popup.
            if (event.key === 'Escape') view.setTabFocusMode(2000);
          },
        }),
        EditorView.contentAttributes.of({
          'aria-label': 'JavaScript solution',
          'aria-describedby': shortcutId,
          spellcheck: 'false',
          autocapitalize: 'off',
          autocorrect: 'off',
        }),
        EditorState.changeFilter.of(
          (transaction) =>
            !transaction.docChanged ||
            transaction.newDoc.length <= maxSourceLength ||
            transaction.newDoc.length < transaction.startState.doc.length ||
            Boolean(transaction.annotation(externalChange))
        ),
        EditorView.updateListener.of((update) => {
          const issueCount = diagnosticCount(update.state);
          if (issueCount !== diagnosticCount(update.startState))
            setIssues(issueCount);
          if (
            update.docChanged &&
            update.transactions.some(
              (transaction) => !transaction.annotation(externalChange)
            )
          ) {
            latest.current.onChange(update.state.doc.toString());
          }
        }),
      ],
    });

    viewRef.current = view;
    return () => {
      viewRef.current = null;
      view.destroy();
    };
  }, [shortcutId, themeConfig]);

  React.useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: externalChange.of(true),
    });
  }, [value]);

  React.useEffect(() => {
    viewRef.current?.dispatch({
      effects: themeConfig.reconfigure(editorTheme(dark)),
    });
  }, [themeConfig, dark]);

  return (
    <Stack spacing={0.75} sx={{ minWidth: 0 }}>
      <Paper
        variant="outlined"
        sx={{
          overflow: 'hidden',
          '&:focus-within': {
            borderColor: 'primary.main',
            boxShadow: (theme) => `0 0 0 1px ${theme.palette.primary.main}`,
          },
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          sx={{
            px: 1.5,
            minHeight: 42,
            bgcolor: 'action.hover',
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          <Typography
            variant="body2"
            component="span"
            sx={{ fontFamily: 'monospace', fontWeight: 600 }}
          >
            solution.js
          </Typography>
          {issues > 0 && (
            <Button
              size="small"
              color="error"
              onClick={() => {
                if (viewRef.current) openLintPanel(viewRef.current);
              }}
            >
              {issues} syntax {issues === 1 ? 'issue' : 'issues'}
            </Button>
          )}
        </Stack>
        <Box ref={host} sx={{ minHeight: 290 }} />
      </Paper>
      <Typography
        id={shortcutId}
        variant="caption"
        color="text.secondary"
        sx={{ px: 0.25 }}
      >
        Run tests with <kbd>Ctrl</kbd> or <kbd>⌘</kbd> + <kbd>Enter</kbd>. Press{' '}
        <kbd>Esc</kbd> then <kbd>Tab</kbd> to leave the editor.
      </Typography>
    </Stack>
  );
}
