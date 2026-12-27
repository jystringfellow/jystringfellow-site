'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/material/Grid';

import type {
  AlgoLensWorkspaceRunSummary,
  AlgoLensWorkspaceTestCase,
} from './AlgoLensWorkspace';

type AlgoLensWorkspaceClientProps = {
  starterCode: string;
  initialFunctionName: string;
  testsStatus: 'idle' | 'generating' | 'ready' | 'running' | 'error';
  testsError: string;
  testCases: AlgoLensWorkspaceTestCase[];
  onRetryTests: () => void;
  onSolutionCodeChange: (code: string) => void;
  onTestRunComplete?: (summary: AlgoLensWorkspaceRunSummary) => void;
};

type TestSummary = {
  passed: number;
  failed: number;
  total: number;
  firstFailure: string;
};

type ExecutedTestResult = {
  description: string;
  passed: boolean;
  expected: unknown;
  actual?: unknown;
  error?: string;
};

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <Box
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        minHeight: 320,
        display: 'grid',
        placeItems: 'center',
      }}
    >
      <Typography variant="body2" color="text.secondary">
        Loading Monaco Editor...
      </Typography>
    </Box>
  ),
});

function isValidIdentifier(name: string) {
  return /^[A-Za-z_$][\w$]*$/.test(name.trim());
}

function inferFunctionName(starterCode: string) {
  const functionMatch = starterCode.match(/function\s+([A-Za-z_$][\w$]*)\s*\(/);
  if (functionMatch?.[1]) {
    return functionMatch[1];
  }

  const constArrowMatch = starterCode.match(
    /const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/,
  );
  if (constArrowMatch?.[1]) {
    return constArrowMatch[1];
  }

  return 'solveChallenge';
}

function formatValue(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function valuesEqual(left: unknown, right: unknown) {
  if (Object.is(left, right)) {
    return true;
  }

  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function toErrorMessage(caught: unknown) {
  return caught instanceof Error ? caught.message : String(caught);
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'then' in value &&
      typeof (value as { then: unknown }).then === 'function',
  );
}

function resolveCandidateFunction(sourceCode: string, functionName: string) {
  const candidate = new Function(
    `${sourceCode}\n;return typeof ${functionName} !== 'undefined' ? ${functionName} : undefined;`,
  )();

  if (typeof candidate !== 'function') {
    throw new Error(
      `Could not find a function named "${functionName}" in solution.ts.`,
    );
  }

  return candidate as (...args: unknown[]) => unknown;
}

export function AlgoLensWorkspaceClient({
  starterCode,
  initialFunctionName,
  testsStatus,
  testsError,
  testCases,
  onRetryTests,
  onSolutionCodeChange,
  onTestRunComplete,
}: AlgoLensWorkspaceClientProps) {
  const [draftCode, setDraftCode] = React.useState(starterCode);
  const [functionName, setFunctionName] = React.useState(
    initialFunctionName || inferFunctionName(starterCode),
  );
  const [hasRunOnce, setHasRunOnce] = React.useState(false);
  const [isRunning, setIsRunning] = React.useState(false);
  const [summary, setSummary] = React.useState<TestSummary | null>(null);
  const [testResults, setTestResults] = React.useState<ExecutedTestResult[]>([]);
  const activeRunRef = React.useRef(0);

  React.useEffect(() => {
    const inferredFunctionName =
      initialFunctionName || inferFunctionName(starterCode);
    setDraftCode(starterCode);
    setFunctionName(inferredFunctionName);
    setHasRunOnce(false);
    setIsRunning(false);
    setSummary(null);
    setTestResults([]);
    activeRunRef.current += 1;
  }, [initialFunctionName, starterCode]);

  React.useEffect(() => {
    onSolutionCodeChange(draftCode);
  }, [draftCode, onSolutionCodeChange]);

  const handleRunTests = () => {
    if (!isValidIdentifier(functionName)) {
      setHasRunOnce(true);
      const invalidSummary = {
        passed: 0,
        failed: 1,
        total: 1,
        firstFailure: 'Enter a valid JavaScript function name before running tests.',
      };
      setSummary(invalidSummary);
      onTestRunComplete?.({
        ...invalidSummary,
        allPassed: false,
      });
      setTestResults([]);
      return;
    }

    if (testsStatus !== 'ready' || testCases.length === 0) {
      return;
    }

    const runId = activeRunRef.current + 1;
    activeRunRef.current = runId;

    setHasRunOnce(true);
    setIsRunning(true);
    setSummary(null);
    setTestResults([]);

    void (async () => {
      try {
        const candidate = resolveCandidateFunction(draftCode, functionName.trim());
        const results: ExecutedTestResult[] = [];

        for (let index = 0; index < testCases.length; index += 1) {
          const testCase = testCases[index];
          const label = testCase.description || `Test ${index + 1}`;

          try {
            const output = candidate(...testCase.args);
            const actual = isPromiseLike(output) ? await output : output;
            const passed = valuesEqual(actual, testCase.expected);

            results.push({
              description: label,
              passed,
              expected: testCase.expected,
              actual,
              error: passed
                ? undefined
                : `Expected ${formatValue(testCase.expected)} but received ${formatValue(actual)}.`,
            });
          } catch (caught) {
            results.push({
              description: label,
              passed: false,
              expected: testCase.expected,
              error: toErrorMessage(caught),
            });
          }
        }

        if (activeRunRef.current !== runId) {
          return;
        }

        const passed = results.filter((result) => result.passed).length;
        const failed = results.length - passed;
        const firstFailure =
          results.find((result) => !result.passed)?.error ?? '';

        setTestResults(results);
        setSummary({
          passed,
          failed,
          total: results.length,
          firstFailure,
        });
        onTestRunComplete?.({
          passed,
          failed,
          total: results.length,
          firstFailure,
          allPassed: failed === 0 && results.length > 0,
        });
      } catch (caught) {
        if (activeRunRef.current !== runId) {
          return;
        }

        const failedSummary = {
          passed: 0,
          failed: 1,
          total: 1,
          firstFailure: toErrorMessage(caught),
        };
        setSummary(failedSummary);
        onTestRunComplete?.({
          ...failedSummary,
          allPassed: false,
        });
        setTestResults([]);
      } finally {
        if (activeRunRef.current === runId) {
          setIsRunning(false);
        }
      }
    })();
  };

  const handleResetCode = () => {
    const inferredFunctionName = inferFunctionName(starterCode);
    activeRunRef.current += 1;
    setDraftCode(starterCode);
    setFunctionName(inferredFunctionName);
    setHasRunOnce(false);
    setIsRunning(false);
    setSummary(null);
    setTestResults([]);
  };

  const testStatusText = testsStatus === 'generating'
    ? 'Preparing tests...'
    : isRunning
    ? 'Running tests...'
    : summary
      ? `${summary.passed}/${summary.total} tests passed`
      : 'Tests not run yet';

  const testStatusColor = testsStatus === 'error'
    ? 'warning'
    : isRunning
    ? 'default'
    : summary && summary.failed === 0 && summary.total > 0
      ? 'success'
      : summary && summary.failed > 0
        ? 'warning'
        : 'default';

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        alignItems={{ xs: 'stretch', sm: 'center' }}
      >
        <TextField
          label="Function name to test"
          value={functionName}
          onChange={(event) => setFunctionName(event.target.value)}
          size="small"
          sx={{ maxWidth: { xs: '100%', sm: 280 } }}
        />
        <Chip size="small" label={testStatusText} color={testStatusColor} />
      </Stack>

      <Grid container spacing={2.5}>
        {/* Monaco Editor and fundamental code controls - xs 12, lg 7.5 */}
        <Grid item xs={12} lg={7.5}>
          <Stack spacing={1.5}>
            <Paper
              variant="outlined"
              sx={{
                overflow: 'hidden',
                borderRadius: 2,
                minHeight: { xs: 360, lg: 620 },
              }}
            >
              <Box
                sx={{
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                  px: 1.5,
                  py: 1,
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(255, 255, 255, 0.04)'
                      : 'rgba(0, 0, 0, 0.03)',
                }}
              >
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  solution.ts
                </Typography>
              </Box>

              <MonacoEditor
                height="580px"
                defaultLanguage="typescript"
                language="typescript"
                theme="vs-dark"
                value={draftCode}
                onChange={(nextValue) => {
                  setDraftCode(nextValue ?? '');
                }}
                options={{
                  minimap: { enabled: false },
                  fontSize: 13,
                  smoothScrolling: true,
                  scrollBeyondLastLine: false,
                  wordWrap: 'on',
                  automaticLayout: true,
                }}
              />
            </Paper>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button
                variant="contained"
                onClick={handleRunTests}
                disabled={
                  testsStatus !== 'ready' ||
                  testCases.length === 0 ||
                  isRunning
                }
              >
                {isRunning ? 'Running tests...' : 'Run tests'}
              </Button>
              <Button variant="outlined" onClick={handleResetCode}>
                Reset code
              </Button>
            </Stack>
          </Stack>
        </Grid>

        {/* Running tests outputs panel - xs 12, lg 4.5. Keeps editor and output visible together */}
        <Grid item xs={12} lg={4.5}>
          <Stack spacing={1.5} sx={{ height: '100%', justifyContent: 'flex-start' }}>
            {testsStatus === 'generating' && (
              <Typography variant="body2" color="text.secondary">
                Building runnable tests from the generated problem...
              </Typography>
            )}

            {testsStatus === 'error' && (
              <Stack spacing={1}>
                <Typography variant="body2" color="warning.main">
                  {testsError || 'Test generation failed for this problem.'}
                </Typography>
                <Button
                  variant="outlined"
                  size="small"
                  onClick={onRetryTests}
                  sx={{ alignSelf: 'flex-start' }}
                >
                  Retry tests only
                </Button>
              </Stack>
            )}

            {summary?.failed ? (
              <Typography variant="body2" color="warning.main" sx={{ wordBreak: 'break-word' }}>
                {summary.firstFailure || 'One or more tests failed.'}
              </Typography>
            ) : null}

            <Paper
              variant="outlined"
              sx={{
                borderRadius: 2,
                overflow: 'hidden',
                flexGrow: 1,
                minHeight: { xs: 240, lg: 460 },
                maxHeight: { lg: 540 },
                overflowY: 'auto',
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(7, 10, 18, 0.65)'
                    : 'rgba(242, 245, 251, 0.8)',
              }}
            >
              {!hasRunOnce ? (
                <Box sx={{ p: 2 }}>
                  {testsStatus !== 'error' && (
                    <Typography variant="body2" color="text.secondary">
                      Press Run tests to execute your code in the browser runner.
                    </Typography>
                  )}
                </Box>
              ) : (
                <Stack spacing={1} sx={{ p: 1.5 }}>
                  {testResults.length > 0 ? (
                    testResults.map((result, index) => (
                      <Paper
                        key={`${result.description}-${index}`}
                        variant="outlined"
                        sx={{ p: 1.1, borderRadius: 1.5 }}
                      >
                        <Stack
                          direction={{ xs: 'column', sm: 'row' }}
                          spacing={1}
                          justifyContent="space-between"
                          alignItems={{ xs: 'flex-start', sm: 'center' }}
                        >
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {result.description}
                          </Typography>
                          <Chip
                            size="small"
                            label={result.passed ? 'PASS' : 'FAIL'}
                            color={result.passed ? 'success' : 'warning'}
                          />
                        </Stack>
                        <Typography
                          variant="caption"
                          color={result.passed ? 'text.secondary' : 'warning.main'}
                          sx={{ display: 'block', mt: 0.75, wordBreak: 'break-all' }}
                        >
                          expected={formatValue(result.expected)}
                        </Typography>
                        {!result.passed && (
                          <Typography
                            variant="caption"
                            color="warning.main"
                            sx={{ display: 'block', mt: 0.35, wordBreak: 'break-all' }}
                          >
                            {result.error || `actual=${formatValue(result.actual)}`}
                          </Typography>
                        )}
                      </Paper>
                    ))
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      {isRunning
                        ? 'Running tests...'
                        : 'No test results yet. Click Run tests to execute all generated cases.'}
                    </Typography>
                  )}
                </Stack>
              )}
            </Paper>

            {testCases.length > 0 && (
              <Stack spacing={0.75} sx={{ maxHeight: { lg: 160 }, overflowY: 'auto', mt: 0.75 }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  Generated test cases
                </Typography>
                {testCases.map((testCase, index) => (
                  <Typography
                    key={`${testCase.description}-${index}`}
                    variant="caption"
                    color="text.secondary"
                    sx={{ wordBreak: 'break-all' }}
                  >
                    {testCase.description}: args={JSON.stringify(testCase.args)} expected={JSON.stringify(testCase.expected)}
                  </Typography>
                ))}
              </Stack>
            )}
          </Stack>
        </Grid>
      </Grid>
    </Stack>
  );
}
