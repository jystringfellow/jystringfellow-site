'use client';

import React from 'react';
import LockIcon from '@mui/icons-material/Lock';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Container from '@mui/material/Container';
import Divider from '@mui/material/Divider';
import Grid from '@mui/material/Grid';
import Select, { SelectChangeEvent } from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { AlgoLensControlCard } from './components/AlgoLensControlCard';
import { AlgoLensProblemPane } from './components/AlgoLensProblemPane';
import {
  AlgorithmId,
  Difficulty,
  getAlgorithmPattern,
} from './algorithms';
import {
  buildGenerationMessages,
  parseGeneratedProblem,
  supportsBrowserLLM,
} from './generator';
import {
  sanitizeRunnableCode,
} from './domain/code-utils';
import { dedupeHints, normalizeHintText } from './domain/hints';
import {
  buildTestsFromReferenceSolution,
  inferTestsFromExamples,
  looksLowSignalTestSet,
  mergeAndNormalizeTests,
  parseFlexibleTestsPayload,
} from './domain/test-generation';
import type { ProblemTestCase } from './domain/types';
import { requestCompletionText } from './llm/completion';
import {
  buildAnswerMessages,
  buildHintMessages,
  buildTestGenerationMessages,
} from './llm/prompts';
import type { WebLLMEngine } from './llm/types';
import { useAlgoLensSession } from './hooks/useAlgoLensSession';

const generationMaxTokens = 1800;
const targetHintCount = 5;
const minimumTestCount = 4;

function waitForPaint() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

export default function AlgoLensDemo() {
  const engineRef = React.useRef<WebLLMEngine | null>(null);
  const workerRef = React.useRef<Worker | null>(null);
  const {
    state,
    setValue,
    updateValue,
    patchValues,
    appendLog,
    incrementTestGenerationAttempt,
  } = useAlgoLensSession();

  const {
    topic,
    algorithmId,
    difficulty,
    modelId,
    loadStatus,
    generateStatus,
    progressText,
    progressValue,
    error,
    problem,
    diagnostics,
    runtimeLog,
    solutionCode,
    userSolutionCode,
    testCases,
    testsStatus,
    testsError,
    testGenerationAttempt,
    hintStatus,
    answerStatus,
    allHints,
    visibleHintCount,
    answerText,
  } = state;

  const setTopic = (value: string) => setValue('topic', value);
  const setAlgorithmId = (value: AlgorithmId) =>
    setValue('algorithmId', value);
  const setDifficulty = (value: Difficulty) => setValue('difficulty', value);
  const setModelId = (value: string) => setValue('modelId', value);
  const setLoadStatus = (value: typeof loadStatus) => setValue('loadStatus', value);
  const setGenerateStatus = (value: typeof generateStatus) =>
    setValue('generateStatus', value);
  const setProgressText = (value: string) => setValue('progressText', value);
  const setProgressValue = (value: number) => setValue('progressValue', value);
  const setError = (value: string) => setValue('error', value);
  const setProblem = (value: typeof problem) => setValue('problem', value);
  const setUserSolutionCode = React.useCallback(
    (value: string) => setValue('userSolutionCode', value),
    [setValue],
  );
  const setTestsError = (value: string) => setValue('testsError', value);
  const setHintStatus = (value: typeof hintStatus) => setValue('hintStatus', value);
  const setAnswerStatus = (value: typeof answerStatus) =>
    setValue('answerStatus', value);
  const setAnswerText = (value: string) => setValue('answerText', value);
  const setAllHints = (
    value: string[] | ((previous: string[]) => string[]),
  ) => {
    updateValue('allHints', (previous) =>
      typeof value === 'function'
        ? value(previous as string[])
        : value,
    );
  };
  const setVisibleHintCount = (
    value: number | ((previous: number) => number),
  ) => {
    updateValue('visibleHintCount', (previous) =>
      typeof value === 'function'
        ? value(previous as number)
        : value,
    );
  };
  const setTestGenerationAttempt = (
    value: number | ((previous: number) => number),
  ) => {
    if (typeof value === 'function') {
      incrementTestGenerationAttempt();
      return;
    }

    setValue('testGenerationAttempt', value);
  };

  const selectedAlgorithm = getAlgorithmPattern(algorithmId);
  const isBusy = loadStatus === 'loading' || generateStatus === 'generating';
  const canGenerate = loadStatus === 'ready' && !isBusy;
  const hasReachedHintLimit = visibleHintCount >= targetHintCount;
  const hasAnswer = Boolean(answerText.trim());

  const refreshDiagnostics = React.useCallback(() => {
    setValue('diagnostics', {
      webGpu: typeof navigator !== 'undefined' && 'gpu' in navigator,
      secureContext: typeof window !== 'undefined' && window.isSecureContext,
      crossOriginIsolated:
        typeof window !== 'undefined' && window.crossOriginIsolated,
      worker: typeof Worker !== 'undefined',
    });
  }, [setValue]);

  React.useEffect(() => {
    refreshDiagnostics();

    const handleWindowError = (event: ErrorEvent) => {
      appendLog(`Window error: ${event.message}`);
    };
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason =
        event.reason instanceof Error
          ? event.reason.message
          : String(event.reason);
      appendLog(`Unhandled rejection: ${reason}`);
    };

    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener(
        'unhandledrejection',
        handleUnhandledRejection
      );
      workerRef.current?.terminate();
    };
  }, [appendLog, refreshDiagnostics]);

  React.useEffect(() => {
    if (!problem) {
      patchValues({
        solutionCode: '',
        userSolutionCode: '',
        testCases: [],
        testsError: '',
        testsStatus: 'idle',
        hintStatus: 'idle',
        answerStatus: 'idle',
        answerText: '',
        allHints: [],
        visibleHintCount: 0,
      });
      return;
    }

    const inferredTests = inferTestsFromExamples(problem.examples);
    patchValues({
      solutionCode: problem.starterCode,
      userSolutionCode: problem.starterCode,
      hintStatus: 'idle',
      answerStatus: 'idle',
      answerText: '',
      allHints: [],
      visibleHintCount: 0,
      testsError: '',
      testCases: inferredTests,
      testsStatus: 'generating',
    });

    let cancelled = false;

    const generateTestCases = async () => {
      if (!engineRef.current) {
        return;
      }

      try {
        appendLog('Generating runnable tests for the in-browser IDE.');
        const referenceSolution = sanitizeRunnableCode(problem.solutionCode);

        const requestGeneratedTests = async (
          existingTests: ProblemTestCase[],
          retryNote = ''
        ) => {
          const text = await requestCompletionText(engineRef.current!, {
            messages: buildTestGenerationMessages({
              problem,
              referenceSolution,
              existingTests,
              minimumTestCount,
              retryNote,
            }),
            temperature: 0.2,
            maxTokens: 620,
          });
          return parseFlexibleTestsPayload(text);
        };

        const referenceTests = buildTestsFromReferenceSolution(
          referenceSolution,
          minimumTestCount,
        );
        let candidateTests = mergeAndNormalizeTests(
          [...inferredTests, ...referenceTests],
          [],
          minimumTestCount,
        );

        if (
          candidateTests.length < minimumTestCount ||
          looksLowSignalTestSet(candidateTests)
        ) {
          const generatedTests = await requestGeneratedTests(candidateTests);
          candidateTests = mergeAndNormalizeTests(
            candidateTests,
            generatedTests,
            minimumTestCount,
          );
        }

        if (
          candidateTests.length < minimumTestCount ||
          looksLowSignalTestSet(candidateTests)
        ) {
          const repairedTests = await requestGeneratedTests(
            candidateTests,
            'Previous attempt produced weak tests. Return stronger edge cases with diverse expected outputs and valid args arrays.'
          );
          candidateTests = mergeAndNormalizeTests(
            candidateTests,
            repairedTests,
            minimumTestCount,
          );
        }

        if (cancelled) {
          return;
        }

        if (
          candidateTests.length >= minimumTestCount &&
          !looksLowSignalTestSet(candidateTests)
        ) {
          patchValues({
            testCases: candidateTests,
            testsStatus: 'ready',
          });
          appendLog(`Prepared ${candidateTests.length} runnable tests.`);
          return;
        }

        patchValues({
          testsStatus: 'error',
          testsError: 'Could not prepare enough tests for this problem.',
          error: 'Could not prepare enough tests for this problem.',
        });
      } catch (caught) {
        if (cancelled) {
          return;
        }
        const message =
          caught instanceof Error
            ? caught.message
            : 'Could not generate runnable tests.';
        appendLog(`Test generation failed: ${message}`);
        const fallbackTests = mergeAndNormalizeTests(
          inferredTests,
          [],
          minimumTestCount,
        );
        if (
          fallbackTests.length >= minimumTestCount &&
          !looksLowSignalTestSet(fallbackTests)
        ) {
          patchValues({
            testCases: fallbackTests,
            testsStatus: 'ready',
          });
          appendLog(`Using ${fallbackTests.length} fallback tests.`);
          return;
        }

        patchValues({
          testsStatus: 'error',
          testsError: message,
        });
      }
    };

    void generateTestCases();

    return () => {
      cancelled = true;
    };
  }, [appendLog, patchValues, problem, testGenerationAttempt]);

  const handleAlgorithmChange = (event: SelectChangeEvent) => {
    setAlgorithmId(event.target.value as AlgorithmId);
  };

  const handleDifficultyChange = (event: SelectChangeEvent) => {
    setDifficulty(event.target.value as Difficulty);
  };

  const handleModelChange = (event: SelectChangeEvent) => {
    engineRef.current = null;
    workerRef.current?.terminate();
    workerRef.current = null;
    setModelId(event.target.value);
    setLoadStatus('idle');
    setProgressText('Model not loaded yet.');
    setProgressValue(0);
    setProblem(null);
  };

  const loadModel = async () => {
    setError('');
    setProblem(null);
    refreshDiagnostics();
    appendLog(`Load requested for ${modelId}.`);

    if (typeof Worker === 'undefined') {
      const message =
        'This browser does not support Web Workers, so WebLLM cannot start.';
      setLoadStatus('unsupported');
      setError(message);
      setProgressText(message);
      appendLog('Stopped: Worker support is unavailable.');
      return;
    }

    if (!window.isSecureContext) {
      const message =
        'WebLLM requires a secure context (HTTPS or localhost). Open this page on localhost or HTTPS and try again.';
      setLoadStatus('unsupported');
      setError(message);
      setProgressText(message);
      appendLog('Stopped: Page is not running in a secure context.');
      return;
    }

    if (!window.crossOriginIsolated) {
      const message =
        'WebLLM requires cross-origin isolation. Add Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp headers for this page and static assets.';
      setLoadStatus('unsupported');
      setError(message);
      setProgressText(message);
      appendLog('Stopped: Page is not cross-origin isolated.');
      return;
    }

    if (!supportsBrowserLLM()) {
      const message =
        'This browser does not expose WebGPU, which WebLLM needs for local inference.';
      setLoadStatus('unsupported');
      setError(message);
      setProgressText(message);
      appendLog('Stopped: WebGPU is not available in this browser.');
      return;
    }

    try {
      setLoadStatus('loading');
      setProgressText('Starting WebLLM in this browser...');
      setProgressValue(2);
      appendLog('UI state updated; starting worker setup.');

      await waitForPaint();

      setProgressText('Starting WebLLM worker...');
      setProgressValue(6);

      const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm');

      workerRef.current?.terminate();
      const worker = new Worker(
        new URL('./webllm.worker.ts', import.meta.url),
        {
          type: 'module',
        }
      );
      worker.addEventListener('error', (event) => {
        appendLog(`Worker error: ${event.message}`);
      });
      worker.addEventListener('messageerror', () => {
        appendLog(
          'Worker message error: browser could not deserialize a worker message.'
        );
      });
      workerRef.current = worker;
      appendLog('Worker created.');

      setProgressText(
        'Connecting the worker to WebGPU and preparing model cache...'
      );
      setProgressValue(10);

      const engine = await CreateWebWorkerMLCEngine(worker, modelId, {
        initProgressCallback: (report) => {
          setProgressText(report.text);
          setProgressValue(Math.max(10, Math.round(report.progress * 100)));
          if (report.text) {
            appendLog(report.text);
          }
        },
      });

      engineRef.current = engine as WebLLMEngine;
      setLoadStatus('ready');
      setProgressText('Local model ready. Generation now runs on this device.');
      setProgressValue(100);
      appendLog('Model ready.');
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : 'WebLLM failed to load the selected model.';
      setLoadStatus('error');
      setError(message);
      setProgressText(
        'Model load failed. Try a smaller model or a WebGPU-capable browser.'
      );
      appendLog(`Load failed: ${message}`);
    }
  };

  const generateProblem = async () => {
    if (!engineRef.current) {
      return;
    }

    try {
      setGenerateStatus('generating');
      setError('');
      setTestsError('');
      setProblem(null);
      appendLog(`Generating ${selectedAlgorithm.label} problem for ${topic}.`);
      const content = await requestCompletionText(engineRef.current, {
        messages: buildGenerationMessages({
          topic,
          algorithm: selectedAlgorithm,
          difficulty,
        }),
        temperature: 0.7,
        maxTokens: generationMaxTokens,
        stream: false,
      });
      setProblem(parseGeneratedProblem(content));
      setGenerateStatus('complete');
      appendLog('Problem generated.');
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : 'The local model could not generate a problem.';
      setGenerateStatus('error');
      setError(message);
      appendLog(`Generation failed: ${message}`);
    }
  };

  const retryTests = () => {
    if (!problem) {
      return;
    }

    setTestsError('');
    setError('');
    setTestGenerationAttempt((attempt) => attempt + 1);
    appendLog('Manual retry requested for test generation.');
  };

  const showNextHint = async () => {
    if (!problem) {
      return;
    }

    if (hasReachedHintLimit) {
      return;
    }

    if (!engineRef.current) {
      return;
    }

    setHintStatus('generating');

    try {
      appendLog('Generating an additional hint.');
      let generatedHint = '';

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const candidate = (
          await requestCompletionText(engineRef.current, {
            messages: buildHintMessages({
              problem,
              algorithmLabel: selectedAlgorithm.label,
              userSolutionCode,
              allHints,
            }),
            temperature: 0.7,
            maxTokens: 110,
          })
        ).trim();

        if (!candidate) {
          continue;
        }

        const candidateKey = normalizeHintText(candidate);
        const hasDuplicate = allHints.some(
          (hint) => normalizeHintText(hint) === candidateKey,
        );
        if (hasDuplicate) {
          continue;
        }

        generatedHint = candidate;
        break;
      }

      if (!generatedHint) {
        const fallbackHints = [
          'Start with one tiny input and write down the exact state your function should update on each step.',
          `Check whether your ${selectedAlgorithm.label} update rule happens in the right order inside the loop.`,
          'Add an explicit edge-case guard for empty or minimal input before your main logic.',
          'Compare your return value shape against the expected output and adjust only that mismatch first.',
          'Instrument one failing case with temporary logs so you can inspect each intermediate state transition.',
        ];

        generatedHint =
          fallbackHints.find(
            (hint) =>
              !allHints.some(
                (existingHint) =>
                  normalizeHintText(existingHint) === normalizeHintText(hint),
              ),
          ) ?? '';
      }

      if (!generatedHint) {
        throw new Error('Hint generation returned duplicate content repeatedly.');
      }

      setAllHints((hints) => dedupeHints([...hints, generatedHint]));
      setVisibleHintCount((count) => count + 1);
      setHintStatus('idle');
      appendLog('Additional hint generated.');
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : 'Could not generate hint.';
      setHintStatus('error');
      appendLog(`Hint generation failed: ${message}`);
      setError(message);
    }
  };

  const showAnswer = async () => {
    if (!problem) {
      return;
    }

    if (!hasReachedHintLimit) {
      return;
    }

    if (hasAnswer) {
      return;
    }

    setAnswerStatus('generating');

    try {
      appendLog('Generating solution walkthrough.');
      let answer = '';

      if (engineRef.current) {
        answer = (
          await requestCompletionText(engineRef.current, {
            messages: buildAnswerMessages({
              problem,
              algorithmLabel: selectedAlgorithm.label,
              userSolutionCode,
            }),
            temperature: 0.2,
            maxTokens: 520,
          })
        ).trim();
      }

      if (!answer) {
        answer = `WALKTHROUGH:\nUse ${selectedAlgorithm.label} to process the input incrementally, maintain only the necessary state at each step, and handle edge cases before your main loop.\n\nSOLUTION_CODE:\n${sanitizeRunnableCode(problem.solutionCode)}`;
      }

      setAnswerText(answer);
      setAnswerStatus('idle');
      appendLog('Answer generated.');
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : 'Could not generate answer.';
      setAnswerStatus('error');
      setError(message);
      appendLog(`Answer generation failed: ${message}`);
    }
  };

  return (
    <Container maxWidth="lg">
      <Box sx={{ mb: { xs: 5, md: 7 } }}>
        <Stack
          direction="row"
          spacing={1}
          flexWrap="wrap"
          useFlexGap
          sx={{ mb: 2 }}
        >
          <Chip icon={<LockIcon />} label="Browser-only LLM" size="small" />
          <Chip label="No backend" size="small" />
          <Chip label="No API key" size="small" />
          <Chip label="No paid calls" size="small" />
        </Stack>
        <Typography variant="h2" component="h1" gutterBottom>
          AlgoLens
        </Typography>
        <Typography variant="h5" color="text.secondary" sx={{ maxWidth: 860 }}>
          Learn algorithms through problems about things you actually care
          about.
        </Typography>
        <Typography
          variant="body1"
          color="text.secondary"
          sx={{ maxWidth: 860, mt: 2 }}
        >
          AlgoLens loads a small WebLLM model in the browser, then generates
          fresh algorithm practice prompts on the user&apos;s device. There is
          no backend endpoint, no secret key, and no metered LLM API behind the
          form.
        </Typography>
      </Box>

      <Grid container spacing={3.5} alignItems="stretch">
        <AlgoLensControlCard
          topic={topic}
          algorithmId={algorithmId}
          difficulty={difficulty}
          modelId={modelId}
          isBusy={isBusy}
          canGenerate={canGenerate}
          loadStatus={loadStatus}
          progressValue={progressValue}
          progressText={progressText}
          error={error}
          diagnostics={diagnostics}
          runtimeLog={runtimeLog}
          onTopicChange={setTopic}
          onAlgorithmChange={handleAlgorithmChange}
          onDifficultyChange={handleDifficultyChange}
          onModelChange={handleModelChange}
          onLoadModel={loadModel}
          onGenerateProblem={generateProblem}
        />

        <AlgoLensProblemPane
          generateStatus={generateStatus}
          problem={problem}
          canGenerate={canGenerate}
          selectedAlgorithm={selectedAlgorithm}
          topic={topic}
          targetHintCount={targetHintCount}
          visibleHintCount={visibleHintCount}
          hintStatus={hintStatus}
          hasReachedHintLimit={hasReachedHintLimit}
          answerStatus={answerStatus}
          hasAnswer={hasAnswer}
          allHints={allHints}
          answerText={answerText}
          testsStatus={testsStatus}
          testsError={testsError}
          testCases={testCases}
          solutionCode={solutionCode}
          onGenerateProblem={generateProblem}
          onShowNextHint={showNextHint}
          onShowAnswer={showAnswer}
          onRetryTests={retryTests}
          onSolutionCodeChange={setUserSolutionCode}
        />
      </Grid>

      <Divider sx={{ my: { xs: 5, md: 7 } }} />

      <Card variant="outlined">
        <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Stack
            direction="row"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            sx={{ mb: 1.5 }}
          >
            <Chip label="Architecture" color="secondary" size="small" />
            <Chip label="Graceful fallback" size="small" />
            <Chip label="Static hosting safe" size="small" />
          </Stack>
          <Typography variant="h4" component="h2" gutterBottom>
            Local-first generation
          </Typography>
          <Typography
            variant="body1"
            color="text.secondary"
            sx={{ maxWidth: 900 }}
          >
            WebLLM downloads model assets to the browser cache and runs
            inference with WebGPU. If a browser cannot support WebGPU or the
            model load fails, AlgoLens does not call a backend replacement. It
            simply explains the limitation and keeps the page usable without
            transmitting prompts, secrets, or user interests off-device.
          </Typography>
        </CardContent>
      </Card>
    </Container>
  );
}
