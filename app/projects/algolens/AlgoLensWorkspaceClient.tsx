'use client';

import React from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Grid from '@mui/material/Grid';
import AlgoLensCodeEditor from './components/AlgoLensCodeEditor';
import {
  runBrowserTests,
  type ExecutedTestResult,
} from './domain/browser-runner';
import type { AlgoLensWorkspaceProps } from './AlgoLensWorkspace';

export function AlgoLensWorkspaceClient({
  starterCode,
  initialFunctionName,
  testsStatus,
  testsError,
  testCases,
  onRetryTests,
  onSolutionCodeChange,
  onTestRunComplete,
}: AlgoLensWorkspaceProps) {
  const [draftCode, setDraftCode] = React.useState(starterCode);
  const [isRunning, setIsRunning] = React.useState(false);
  const [error, setError] = React.useState('');
  const [results, setResults] = React.useState<ExecutedTestResult[]>([]);
  const activeRun = React.useRef<AbortController | null>(null);

  const [previousChallenge, setPreviousChallenge] = React.useState({
    starterCode,
    initialFunctionName,
    testCases,
  });

  if (
    previousChallenge.starterCode !== starterCode ||
    previousChallenge.initialFunctionName !== initialFunctionName ||
    previousChallenge.testCases !== testCases
  ) {
    setPreviousChallenge({ starterCode, initialFunctionName, testCases });
    setDraftCode(starterCode);
    setResults([]);
    setError('');
    setIsRunning(false);
  }

  React.useEffect(
    () => () => {
      activeRun.current?.abort();
      activeRun.current = null;
    },
    [starterCode, initialFunctionName, testCases]
  );

  const updateDraft = (code: string) => {
    activeRun.current?.abort();
    activeRun.current = null;
    setIsRunning(false);
    setResults([]);
    setError('');
    setDraftCode(code);
    onSolutionCodeChange?.(code);
  };

  const handleRunTests = async (code: string) => {
    if (activeRun.current || testsStatus !== 'ready' || testCases.length === 0)
      return;
    const run = new AbortController();
    activeRun.current = run;
    setResults([]);
    setError('');
    setIsRunning(true);

    try {
      const nextResults = await runBrowserTests(
        code,
        initialFunctionName || 'solveChallenge',
        testCases,
        run.signal
      );
      if (run.signal.aborted) return;
      const passed = nextResults.filter((result) => result.passed).length;
      const failed = nextResults.length - passed;
      const firstFailure = nextResults.find((result) => !result.passed);
      setResults(nextResults);
      onTestRunComplete?.({
        passed,
        failed,
        total: nextResults.length,
        allPassed: failed === 0 && passed > 0,
        firstFailure:
          firstFailure?.error ??
          (firstFailure
            ? `Expected ${firstFailure.expected}, received ${firstFailure.actual ?? 'undefined'}.`
            : ''),
      });
    } catch (caught) {
      if (run.signal.aborted) return;
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (activeRun.current === run) {
        activeRun.current = null;
        setIsRunning(false);
      }
    }
  };

  const passed = results.filter((result) => result.passed).length;

  return (
    <Grid container spacing={2.5}>
      <Grid item xs={12} md={7} sx={{ minWidth: 0 }}>
        <Stack spacing={1.5}>
          <AlgoLensCodeEditor
            value={draftCode}
            onChange={updateDraft}
            onRun={handleRunTests}
          />
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button
              variant="contained"
              disabled={
                isRunning || testsStatus !== 'ready' || testCases.length === 0
              }
              onClick={() => void handleRunTests(draftCode)}
            >
              {isRunning ? 'Running tests…' : 'Run tests'}
            </Button>
            <Button
              onClick={() => updateDraft(starterCode)}
              disabled={draftCode === starterCode}
            >
              Reset code
            </Button>
          </Stack>
        </Stack>
      </Grid>
      <Grid item xs={12} md={5}>
        <Stack spacing={1.25} aria-live="polite">
          <Typography variant="h6" component="h3">
            Test results
          </Typography>
          {testsStatus === 'generating' && (
            <Typography>Preparing tests…</Typography>
          )}
          {testsStatus === 'error' && (
            <>
              <Alert severity="warning">{testsError}</Alert>
              <Button onClick={onRetryTests}>Retry tests</Button>
            </>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          {isRunning && (
            <Typography>Running {testCases.length} cases…</Typography>
          )}
          {results.length === 0 &&
            !isRunning &&
            !error &&
            testsStatus === 'ready' && (
              <Typography color="text.secondary">
                Run your solution against {testCases.length} cases.
              </Typography>
            )}
          {results.length > 0 && (
            <Alert severity={passed === results.length ? 'success' : 'warning'}>
              {passed} of {results.length} tests passed.
            </Alert>
          )}
          {results.map((result, index) => (
            <Paper
              key={index}
              variant="outlined"
              sx={{ p: 1.25, overflowWrap: 'anywhere' }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip
                  size="small"
                  label={result.passed ? 'Pass' : 'Fail'}
                  color={result.passed ? 'success' : 'warning'}
                />
                <Typography variant="body2">{result.description}</Typography>
              </Stack>
              {!result.passed && (
                <Stack spacing={0.5} sx={{ mt: 0.75 }}>
                  <Typography variant="body2" component="code">
                    {initialFunctionName}(
                    {testCases[index].args
                      .map((arg) => JSON.stringify(arg))
                      .join(', ')}
                    )
                  </Typography>
                  <Typography variant="body2">
                    {result.error ??
                      `Expected ${result.expected}, received ${result.actual ?? 'undefined'}.`}
                  </Typography>
                </Stack>
              )}
            </Paper>
          ))}
        </Stack>
      </Grid>
    </Grid>
  );
}
