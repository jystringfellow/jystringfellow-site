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
import Image from 'next/image';
import type { AlgoLensWorkspaceRunSummary } from './AlgoLensWorkspace';
import { AlgoLensControlCard } from './components/AlgoLensControlCard';
import { AlgoLensProblemPane } from './components/AlgoLensProblemPane';
import {
  AlgorithmId,
  Difficulty,
  getAlgorithmPattern,
} from './algorithms';
import {
  buildGenerationMessages,
  evaluateGeneratedProblemQuality,
  parseGeneratedProblem,
  supportsBrowserLLM,
  type GeneratedProblem,
  type ProblemQualityDiagnostics,
} from './generator';
import {
  buildChallengeSpec,
  parseWorkshopSpec,
  type ChallengeSpec,
} from './domain/challenge-spec';
import {
  validateChallengeSpec,
  checkStaticContradictions,
  type ValidationErrorCategory,
} from './domain/challenge-validator';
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
  buildImplementationMessages,
  buildAnswerMessages,
  buildHintMessages,
  buildTestGenerationMessages,
  buildWorkshopMessages,
} from './llm/prompts';
import type { LlmMessage } from './llm/types';
import type { WebLLMEngine } from './llm/types';
import { useAlgoLensSession } from './hooks/useAlgoLensSession';

const generationMaxTokens = 1800;
const targetHintCount = 5;
const minimumTestCount = 4;
const maxGenerationAttempts = 4;
const maxValidationAttempts = 3;
const workshopMaxTokens = 900;
const implementationMaxTokens = 1400;

type ImplementationPayload = {
  starterCode: string;
  referenceSolution: string;
};

function containsStandaloneEllipsis(source: string) {
  return /(?:^|\n)\s*\.\.\.\s*;?\s*(?=\n|$)/.test(source);
}

function hasValidSolveChallengeFunction(source: string) {
  const signatureMatch = source.match(/function\s+solveChallenge\s*\(([^)]*)\)/);
  if (!signatureMatch?.[1]) {
    return false;
  }

  const parameterCount = signatureMatch[1]
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean).length;

  if (parameterCount !== 1) {
    return false;
  }

  try {
    new Function(`${source}\nreturn true;`);
    return true;
  } catch {
    return false;
  }
}

function parseImplementationPayload(raw: string): ImplementationPayload | null {
  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw.slice(firstBrace, lastBrace + 1)) as {
      starterCode?: unknown;
      referenceSolution?: unknown;
    };

    const starterCode =
      typeof parsed.starterCode === 'string' ? parsed.starterCode.trim() : '';
    const referenceSolution =
      typeof parsed.referenceSolution === 'string'
        ? parsed.referenceSolution.trim()
        : '';

    const sanitizedStarterCode = sanitizeRunnableCode(starterCode);
    const sanitizedReferenceSolution = sanitizeRunnableCode(referenceSolution);

    if (!sanitizedStarterCode || !sanitizedReferenceSolution) {
      return null;
    }

    if (
      containsStandaloneEllipsis(sanitizedStarterCode) ||
      containsStandaloneEllipsis(sanitizedReferenceSolution)
    ) {
      return null;
    }

    if (
      !hasValidSolveChallengeFunction(sanitizedStarterCode) ||
      !hasValidSolveChallengeFunction(sanitizedReferenceSolution)
    ) {
      return null;
    }

    return {
      starterCode: sanitizedStarterCode,
      referenceSolution: sanitizedReferenceSolution,
    };
  } catch {
    return null;
  }
}

function buildProblemFromSpec(
  spec: ChallengeSpec,
  algorithmLabel: string,
  implementation: ImplementationPayload,
): GeneratedProblem {
  const examples = spec.examples
    .map(
      (example) =>
        `Input: ${JSON.stringify(example.input)} Output: ${JSON.stringify(example.output)}`,
    )
    .slice(0, 4);

  const canonicalMapping = [
    `Apply ${algorithmLabel} state transitions over the frozen input contract.`,
    `Input contract: ${spec.inputContract.shapeDescription}`,
    ...spec.constraints.slice(0, 2),
    ...spec.edgeCases.slice(0, 1).map((edgeCase) => `Edge case focus: ${edgeCase}`),
  ].slice(0, 5);

  return {
    title: spec.title,
    problemStatement: spec.problemStatement,
    examples,
    canonicalMapping,
    starterCode: implementation.starterCode,
    solutionCode: implementation.referenceSolution,
  };
}

function cleanHintCandidate(text: string) {
  return text
    .replace(/^[-*]\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPromptEchoHint(text: string) {
  const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return true;
  }

  return (
    /problem title:|problem statement:|algorithm:|starter code:|reference solution:/i.test(
      normalized,
    ) ||
    /generate one new hint|previously shown hints|student current code|do not reveal/i.test(
      normalized,
    ) ||
    normalized.length < 24
  );
}

function extractWalkthroughText(answer: string) {
  const match = answer.match(
    /WALKTHROUGH\s*:\s*([\s\S]*?)(?:\n\s*SOLUTION_CODE\s*:|$)/i,
  );
  if (match?.[1]?.trim()) {
    return match[1].trim();
  }

  return answer.trim();
}

function buildGuaranteedAnswerText(
  walkthroughText: string,
  referenceSolution: string,
  algorithmLabel: string,
) {
  const safeWalkthrough = walkthroughText.trim()
    ? walkthroughText.trim()
    : `Use ${algorithmLabel} to process the input incrementally, maintain only the necessary state at each step, and handle edge cases before your main loop.`;

  const safeSolution = referenceSolution.trim()
    ? referenceSolution.trim()
    : `function solveChallenge(input) {\n  return null;\n}`;

  return `WALKTHROUGH:\n${safeWalkthrough}\n\nSOLUTION_CODE:\n${safeSolution}`;
}

function normalizeWalkthroughText(text: string) {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\r/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isLowSignalWalkthrough(text: string) {
  const normalized = normalizeWalkthroughText(text).toLowerCase();
  if (!normalized || normalized.length < 80) {
    return true;
  }

  return (
    /would you like|step backward|here is a breakdown|real-world tests|hardcoded/i.test(
      normalized,
    ) ||
    /your code|student code|fails? tests?/i.test(normalized)
  );
}

function buildCanonicalWalkthrough(problem: GeneratedProblem, algorithmLabel: string) {
  const firstExample = problem.examples[0]?.replace(/\s+/g, ' ').trim();

  return [
    `1. Translate the prompt into a dynamic ${algorithmLabel} pass over the input data structure.`,
    '2. Initialize the output container and any algorithm state before the loop starts.',
    '3. Traverse the input while comparing current values dynamically from the input itself instead of hardcoded literals.',
    '4. Update the state each step and append to the output only when the rule from the problem statement is satisfied.',
    '5. Return the final output after processing the full input.',
    'Complexity: use a single linear traversal where possible for O(n) time; extra space depends on output and state.',
    firstExample ? `Sanity check with Example 1: ${firstExample}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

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
    hasSolvedProblem,
    generationDiagnostics,
    generationAttempts,
    workshopChat,
    workshopInput,
    workshopStatus,
    workshopError,
    workshopSpecDraft,
    workflowPhase,
    frozenSpec,
    validationCategory,
    validationMessage,
    validationAttempts,
    validationTelemetry,
    qualityRejectionCount,
    specFreezeFailureCount,
  } = state;

  const setTopic = (value: string) => {
    setValue('topic', value);
    if (value.trim().length > 0 && workshopError) {
      setValue('workshopError', '');
    }
  };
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
  const setAllHints = React.useCallback(
    (value: string[] | ((previous: string[]) => string[])) => {
      updateValue('allHints', (previous) =>
        typeof value === 'function'
          ? value(previous as string[])
          : value,
      );
    },
    [updateValue],
  );
  const setVisibleHintCount = React.useCallback(
    (value: number | ((previous: number) => number)) => {
      updateValue('visibleHintCount', (previous) =>
        typeof value === 'function'
          ? value(previous as number)
          : value,
      );
    },
    [updateValue],
  );
  const setWorkshopInput = (value: string) => setValue('workshopInput', value);
  const setWorkshopError = (value: string) => setValue('workshopError', value);
  const incrementValidationTelemetry = React.useCallback(
    (category: ValidationErrorCategory) => {
      updateValue('validationTelemetry', (previous) => {
        const current = previous as typeof validationTelemetry;
        return {
          ...current,
          [category]: (current[category] ?? 0) + 1,
        };
      });
    },
    [updateValue, validationTelemetry],
  );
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
  const hasUnlockedWalkthrough = hasReachedHintLimit || hasSolvedProblem;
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
      if (engineRef.current) {
        engineRef.current.unload().catch((e) => {
          console.warn('Soft GPU unload exception on unmount:', e);
        });
        engineRef.current = null;
      }
      workerRef.current?.terminate();
      workerRef.current = null;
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
        hasSolvedProblem: false,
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

        let candidateTests = mergeAndNormalizeTests(
          inferredTests,
          [],
          minimumTestCount,
        );

        if (
          candidateTests.length < minimumTestCount ||
          looksLowSignalTestSet(candidateTests)
        ) {
          const referenceTests = buildTestsFromReferenceSolution(
            referenceSolution,
            minimumTestCount + 2,
            candidateTests.length > 0 ? candidateTests : inferredTests,
          );
          candidateTests = mergeAndNormalizeTests(
            candidateTests,
            referenceTests,
            minimumTestCount,
          );
        }

        if (
          candidateTests.length < minimumTestCount ||
          looksLowSignalTestSet(candidateTests)
        ) {
          const generatedTests = await requestGeneratedTests(
            candidateTests,
            'Keep tests strictly aligned with EXAMPLES and use one input argument per case.',
          );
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

        if (
          candidateTests.length < minimumTestCount ||
          looksLowSignalTestSet(candidateTests)
        ) {
          const finalReferenceTests = buildTestsFromReferenceSolution(
            referenceSolution,
            minimumTestCount + 4,
            candidateTests.length > 0 ? candidateTests : inferredTests,
          );
          candidateTests = mergeAndNormalizeTests(
            candidateTests,
            finalReferenceTests,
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
    if (engineRef.current) {
      engineRef.current.unload().catch((e) => {
        console.warn('Soft GPU unload exception on model change:', e);
      });
      engineRef.current = null;
    }
    workerRef.current?.terminate();
    workerRef.current = null;
    patchValues({
      modelId: event.target.value,
      loadStatus: 'idle',
      progressText: 'Model not loaded yet.',
      progressValue: 0,
      problem: null,
      hasSolvedProblem: false,
      generationDiagnostics: null,
      generationAttempts: [],
      workflowPhase: 'workshop',
      frozenSpec: null,
      validationCategory: '',
      validationMessage: '',
      validationAttempts: 0,
      validationTelemetry: {
        SIGNATURE_INVALID: 0,
        EXECUTION_TIMEOUT: 0,
        OUTPUT_MISMATCH: 0,
        RUNTIME_EXCEPTION: 0,
      },
      qualityRejectionCount: 0,
      specFreezeFailureCount: 0,
      workshopChat: [],
      workshopInput: '',
      workshopStatus: 'idle',
      workshopError: '',
      workshopSpecDraft: null,
    });
  };

  const loadModel = async () => {
    setError('');
    setProblem(null);
    refreshDiagnostics();
    appendLog(`Load requested for ${modelId}.`);

    if (engineRef.current) {
      try {
        appendLog('Unloading previous WebLLM engine model/GPU state...');
        await engineRef.current.unload();
      } catch (e) {
        console.warn('Soft GPU unload exception during reload:', e);
      }
      engineRef.current = null;
    }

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

  const sendWorkshopMessage = async () => {
    const trimmedInput = workshopInput.trim();
    if (!trimmedInput) {
      return;
    }

    const sendMessage = async (messageContent: string) => {
      if (!engineRef.current) {
        setWorkshopError('Load the local model before using workshop chat.');
        return;
      }

      const nextHistory: LlmMessage[] = [
        ...workshopChat,
        {
          role: 'user',
          content: messageContent,
        },
      ];

      patchValues({
        workshopChat: nextHistory,
        workshopInput: '',
        workshopStatus: 'generating',
        workshopError: '',
        workflowPhase: 'workshop',
        generateStatus: 'idle',
        error: '',
      });

      try {
        const assistantText = (
          await requestCompletionText(engineRef.current, {
            messages: buildWorkshopMessages(nextHistory),
            temperature: 0.5,
            maxTokens: workshopMaxTokens,
          })
        ).trim();

        const updatedHistory: LlmMessage[] = [
          ...nextHistory,
          {
            role: 'assistant',
            content: assistantText,
          },
        ];

        const parsedSpec = parseWorkshopSpec(
          assistantText,
          selectedAlgorithm.id,
          difficulty,
        );

        patchValues({
          workshopChat: updatedHistory,
          workshopStatus: 'idle',
          workshopSpecDraft: parsedSpec ?? workshopSpecDraft,
        });

        if (parsedSpec) {
          appendLog('Workshop produced a structured spec draft.');
        }
      } catch (caught) {
        const message =
          caught instanceof Error
            ? caught.message
            : 'Workshop chat request failed.';
        patchValues({
          workshopStatus: 'error',
          workshopError: message,
        });
        appendLog(`Workshop failed: ${message}`);
      }
    };

    await sendMessage(trimmedInput);
  };

  const seedWorkshopDefaults = async () => {
    if (!engineRef.current) {
      setWorkshopError('Load the local model before clicking Get Started.');
      return;
    }

    const trimmedTopic = topic.trim();
    if (!trimmedTopic) {
      setWorkshopError('Enter a theme or topic before clicking Get Started.');
      return;
    }

    const defaultTopic = trimmedTopic;
    const seedPrompt = `Create a sane default workshop spec for this challenge.
Theme/topic: ${defaultTopic}
Algorithm pattern: ${selectedAlgorithm.id}
Difficulty: ${difficulty}

Requirements:
- Keep the challenge deterministic and practical.
- Use solveChallenge(input) with exactly one parameter.
- Provide at least 2 examples with valid JSON literals.
- Return the markdown JSON spec block when ready.`;

    const nextHistory: LlmMessage[] = [
      ...workshopChat,
      {
        role: 'user',
        content: seedPrompt,
      },
    ];

    patchValues({
      workshopChat: nextHistory,
      workshopStatus: 'generating',
      workshopError: '',
      workflowPhase: 'workshop',
      generateStatus: 'idle',
      error: '',
    });

    try {
      const assistantText = (
        await requestCompletionText(engineRef.current, {
          messages: buildWorkshopMessages(nextHistory),
          temperature: 0.5,
          maxTokens: workshopMaxTokens,
        })
      ).trim();

      const updatedHistory: LlmMessage[] = [
        ...nextHistory,
        {
          role: 'assistant',
          content: assistantText,
        },
      ];

      const parsedSpec = parseWorkshopSpec(
        assistantText,
        selectedAlgorithm.id,
        difficulty,
      );

      patchValues({
        workshopChat: updatedHistory,
        workshopStatus: 'idle',
        workshopSpecDraft: parsedSpec ?? workshopSpecDraft,
      });

      if (parsedSpec) {
        appendLog('Seeded workshop defaults and produced structured spec draft.');
      }
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : 'Workshop chat request failed.';
      patchValues({
        workshopStatus: 'error',
        workshopError: message,
      });
      appendLog(`Workshop failed: ${message}`);
    }
  };

  const returnToWorkshop = () => {
    patchValues({
      workflowPhase: 'workshop',
      generateStatus: 'idle',
      error: '',
      validationCategory: '',
      validationMessage: '',
    });
  };

  const generateProblemFromSpec = async (spec: ChallengeSpec) => {
    if (!engineRef.current) {
      return;
    }

    try {
      setGenerateStatus('generating');
      setError('');
      setTestsError('');
      patchValues({
        hasSolvedProblem: false,
        generationDiagnostics: null,
        generationAttempts: [],
        workflowPhase: 'spec-freeze',
        frozenSpec: spec,
        validationCategory: '',
        validationMessage: '',
        validationAttempts: 0,
      });
      setProblem(null);
      appendLog('Starting challenge generation from frozen workshop spec.');

      const temperatures = [0.35, 0.25, 0.2, 0.15];
      const attempts = [] as typeof generationAttempts;

      let acceptedProblem: GeneratedProblem | null = null;
      let acceptedDiagnostics: ProblemQualityDiagnostics | null = null;
      let validationRetryNote = '';
      let validationFailureCategory: ValidationErrorCategory | '' = '';
      let validationFailureMessage = '';
      let totalValidationAttempts = 0;

      for (
        let attempt = 0;
        attempt < Math.min(maxGenerationAttempts, temperatures.length);
        attempt += 1
      ) {
        const implementationText = await requestCompletionText(engineRef.current, {
          messages: buildImplementationMessages({
            spec,
            algorithmLabel: selectedAlgorithm.label,
            retryNote: validationRetryNote,
          }),
          temperature: temperatures[attempt] ?? 0.2,
          maxTokens: implementationMaxTokens,
        });

        const implementation = parseImplementationPayload(implementationText);
        if (!implementation) {
          updateValue(
            'qualityRejectionCount',
            (previous) => (previous as number) + 1,
          );
          validationRetryNote =
            'Previous response did not return a valid implementation payload. Return only the required JSON object with syntactically valid solveChallenge(input) code for both starterCode and referenceSolution, and never use placeholder ellipsis (...).';
          appendLog(
            `Implementation attempt ${attempt + 1} returned invalid payload; retrying.`,
          );
          continue;
        }

        const candidateProblem = buildProblemFromSpec(
          spec,
          selectedAlgorithm.label,
          implementation,
        );
        const diagnostics = evaluateGeneratedProblemQuality(candidateProblem);
        attempts.push({
          attempt: attempt + 1,
          diagnostics,
        });

        patchValues({ workflowPhase: 'validating' });
        const validation = validateChallengeSpec(spec, candidateProblem.solutionCode);
        totalValidationAttempts += 1;

        if (!validation.success) {
          validationFailureCategory = validation.errorCategory ?? 'RUNTIME_EXCEPTION';
          validationFailureMessage =
            validation.errorMessage ??
            'Validation failed while executing reference solution against spec examples.';
          incrementValidationTelemetry(validationFailureCategory);
          validationRetryNote =
            `Previous implementation failed validation (${validationFailureCategory}): ${validationFailureMessage}. Fix the implementation while keeping the same spec.`;
          patchValues({
            workflowPhase: 'spec-freeze',
            validationCategory: validationFailureCategory,
            validationMessage: validationFailureMessage,
            validationAttempts: totalValidationAttempts,
          });

          if (totalValidationAttempts >= maxValidationAttempts) {
            appendLog(
              `Validation retry budget reached (${maxValidationAttempts}); stopping.`,
            );
            break;
          }

          continue;
        }

        acceptedProblem = candidateProblem;
        acceptedDiagnostics = diagnostics;
        appendLog(`Implementation attempt ${attempt + 1} accepted after validation.`);
        break;
      }

      patchValues({
        generationAttempts: attempts,
        generationDiagnostics: acceptedDiagnostics,
        validationAttempts: totalValidationAttempts,
      });

      if (!acceptedProblem) {
        patchValues({
          workflowPhase: 'failed',
          validationCategory: validationFailureCategory,
          validationMessage:
            validationFailureMessage ||
            'Could not produce a validated implementation from workshop spec.',
        });
        throw new Error(
          validationFailureMessage ||
            'Generation from workshop spec failed validation and retry budgets.',
        );
      }

      patchValues({
        workflowPhase: 'ide-ready',
        frozenSpec: spec,
        validationCategory: '',
        validationMessage: '',
      });
      setProblem(acceptedProblem);
      setGenerateStatus('complete');
      appendLog('Challenge generated from workshop spec.');
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : 'Spec-driven generation failed.';
      setGenerateStatus('error');
      setError(message);
      appendLog(`Spec-driven generation failed: ${message}`);
    }
  };

  const startChallengeFromWorkshop = async () => {
    if (!workshopSpecDraft) {
      setWorkshopError(
        'Workshop needs a valid JSON spec draft before starting the challenge.',
      );
      return;
    }

    const contradiction = checkStaticContradictions(workshopSpecDraft.examples);
    if (contradiction) {
      setWorkshopError(
        `Cannot start challenge: ${contradiction}`,
      );
      return;
    }

    patchValues({
      frozenSpec: workshopSpecDraft,
      workflowPhase: 'spec-freeze',
      workshopError: '',
    });
    await generateProblemFromSpec(workshopSpecDraft);
  };

  const generateProblem = async () => {
    if (!engineRef.current) {
      return;
    }

    try {
      setGenerateStatus('generating');
      setError('');
      setTestsError('');
      patchValues({
        hasSolvedProblem: false,
        generationDiagnostics: null,
        generationAttempts: [],
        workflowPhase: 'spec-freeze',
        frozenSpec: null,
        validationCategory: '',
        validationMessage: '',
        validationAttempts: 0,
      });
      setProblem(null);
      appendLog(
        `Generating ${selectedAlgorithm.label} problem for ${
          topic.trim() || 'an open-ended theme'
        }.`
      );
      const baseRetryNotes = [
        '',
        'Previous output was low quality. Provide concrete story details, exactly 4 valid EXAMPLES lines (Input/Output JSON), and ensure starter code is incomplete while solution code is correct and non-trivial. Every EXAMPLE must use one input literal for solveChallenge(input).',
        'Previous output still failed quality checks. Do not repeat templates or placeholders. Return a complete MAPPING section with real bullets, valid solveChallenge code blocks, and 4 realistic examples tied to the same input schema with unique inputs and deterministic outputs.',
      ];
      const temperatures = [0.45, 0.35, 0.25, 0.2];

      let parsedProblem: GeneratedProblem | null = null;
      let frozenSpecCandidate: ChallengeSpec | null = null;
      let acceptedDiagnostics: ProblemQualityDiagnostics | null = null;
      const attempts = [] as typeof generationAttempts;
      let validationRetryNote = '';
      let validationFailureCategory: ValidationErrorCategory | '' = '';
      let validationFailureMessage = '';
      let totalValidationAttempts = 0;

      for (
        let attempt = 0;
        attempt < Math.min(maxGenerationAttempts, temperatures.length);
        attempt += 1
      ) {
        const mergedRetryNote = [
          baseRetryNotes[attempt] ?? baseRetryNotes[baseRetryNotes.length - 1],
          validationRetryNote,
        ]
          .filter(Boolean)
          .join('\n');

        const content = await requestCompletionText(engineRef.current, {
          messages: buildGenerationMessages({
            topic,
            algorithm: selectedAlgorithm,
            difficulty,
            retryNote: mergedRetryNote,
          }),
          temperature: temperatures[attempt] ?? 0.25,
          maxTokens: generationMaxTokens,
          stream: false,
        });

        parsedProblem = parseGeneratedProblem(content, {
          topic,
          algorithm: selectedAlgorithm,
          difficulty,
        });

        const diagnostics = evaluateGeneratedProblemQuality(parsedProblem);
        attempts.push({
          attempt: attempt + 1,
          diagnostics,
        });

        if (diagnostics.passed) {
          patchValues({ workflowPhase: 'validating' });
          appendLog(`Generation attempt ${attempt + 1} reached spec validation.`);

          const builtSpec = buildChallengeSpec(
            parsedProblem,
            selectedAlgorithm.id,
            difficulty,
          );

          if (!builtSpec) {
            updateValue(
              'specFreezeFailureCount',
              (previous) => (previous as number) + 1,
            );
            validationRetryNote =
              'Previous output could not be frozen into a deterministic spec. Ensure every example parses to strict JSON literals and has deterministic output.';
            validationFailureCategory = 'OUTPUT_MISMATCH';
            validationFailureMessage =
              'Spec freeze failed because examples were not deterministic or parseable.';
            appendLog(
              `Generation attempt ${attempt + 1} failed spec freeze; retrying.`,
            );
            patchValues({
              workflowPhase: 'spec-freeze',
              validationCategory: validationFailureCategory,
              validationMessage: validationFailureMessage,
            });
            continue;
          }

          const validation = validateChallengeSpec(
            builtSpec,
            parsedProblem.solutionCode,
          );
          totalValidationAttempts += 1;

          if (!validation.success) {
            validationFailureCategory = validation.errorCategory ?? 'RUNTIME_EXCEPTION';
            incrementValidationTelemetry(validationFailureCategory);
            validationFailureMessage =
              validation.errorMessage ??
              'Validation failed while executing the generated reference solution.';
            validationRetryNote =
              `Previous output failed validation (${validationFailureCategory}): ${validationFailureMessage}. Regenerate with the same single-input schema and ensure solution output matches all examples exactly.`;

            appendLog(
              `Generation attempt ${attempt + 1} failed validation (${validationFailureCategory}); retrying.`,
            );
            patchValues({
              workflowPhase: 'spec-freeze',
              validationCategory: validationFailureCategory,
              validationMessage: validationFailureMessage,
              validationAttempts: totalValidationAttempts,
            });

            if (totalValidationAttempts >= maxValidationAttempts) {
              validationFailureMessage =
                `${validationFailureMessage} Reached validation retry budget (${maxValidationAttempts}).`;
              appendLog(
                `Validation retry budget reached (${maxValidationAttempts}); stopping generation retries.`,
              );
              break;
            }
            continue;
          }

          acceptedDiagnostics = diagnostics;
          frozenSpecCandidate = builtSpec;
          appendLog(
            `Generation attempt ${attempt + 1} accepted (quality ${diagnostics.score}/10).`,
          );
          break;
        }

        appendLog(
          `Generation attempt ${attempt + 1} rejected (quality ${diagnostics.score}/10); retrying with stricter constraints.`,
        );
        updateValue(
          'qualityRejectionCount',
          (previous) => (previous as number) + 1,
        );
      }

      patchValues({
        generationAttempts: attempts,
        generationDiagnostics:
          acceptedDiagnostics ??
          attempts[attempts.length - 1]?.diagnostics ??
          null,
        validationAttempts: totalValidationAttempts,
      });

      if (!parsedProblem || !acceptedDiagnostics || !frozenSpecCandidate) {
        patchValues({
          workflowPhase: 'failed',
          validationCategory: validationFailureCategory,
          validationMessage:
            validationFailureMessage ||
            'Generated problem failed spec freeze or validation checks.',
        });
        throw new Error(
          validationFailureMessage ||
            'Generated problem quality/validation was too low. Please try again or switch to a larger local model.',
        );
      }

      patchValues({
        workflowPhase: 'ide-ready',
        frozenSpec: frozenSpecCandidate,
        validationCategory: '',
        validationMessage: '',
      });
      setProblem(parsedProblem);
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

  const handleTestRunComplete = React.useCallback(
    (summary: AlgoLensWorkspaceRunSummary) => {
      if (!summary.allPassed || hasSolvedProblem) {
        return;
      }

      const solvedMessage =
        'Nice work. Your solution passes all tests, so walkthrough is now unlocked.';

      patchValues({ hasSolvedProblem: true });
      setAllHints((hints) => dedupeHints([...hints, solvedMessage]));
      setVisibleHintCount((count) => Math.max(count, 1));
      appendLog('All tests passed. Hint generation locked and walkthrough unlocked.');
    },
    [appendLog, hasSolvedProblem, patchValues, setAllHints, setVisibleHintCount],
  );

  const showNextHint = async () => {
    if (!problem) {
      return;
    }

    if (hasSolvedProblem) {
      const solvedMessage =
        'Nice work. Your solution already passes all tests, so focus on the walkthrough for deeper insight.';
      setAllHints((hints) => dedupeHints([...hints, solvedMessage]));
      setVisibleHintCount((count) => Math.max(count, 1));
      appendLog('Skipped hint generation because the problem is already solved.');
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
        const candidate = cleanHintCandidate(
          (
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
          ).trim(),
        );

        if (!candidate || isPromptEchoHint(candidate)) {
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

    if (!hasUnlockedWalkthrough) {
      return;
    }

    if (hasAnswer) {
      return;
    }

    setAnswerStatus('generating');

    try {
      appendLog('Generating solution walkthrough.');
      let answer = '';
      const referenceSolution = sanitizeRunnableCode(problem.solutionCode);

      if (engineRef.current) {
        answer = (
          await requestCompletionText(engineRef.current, {
            messages: buildAnswerMessages({
              problem,
              algorithmLabel: selectedAlgorithm.label,
            }),
            temperature: 0.2,
            maxTokens: 520,
          })
        ).trim();
      }

        const extractedWalkthrough = normalizeWalkthroughText(
          extractWalkthroughText(answer),
        );
        const reliableWalkthrough = isLowSignalWalkthrough(extractedWalkthrough)
          ? buildCanonicalWalkthrough(problem, selectedAlgorithm.label)
          : extractedWalkthrough;

      const finalAnswer = buildGuaranteedAnswerText(
          reliableWalkthrough,
        referenceSolution,
        selectedAlgorithm.label,
      );

      setAnswerText(finalAnswer);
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
          spacing={1.5}
          alignItems="center"
          sx={{ mb: 1 }}
        >
          <Box
            sx={{
              width: { xs: 48, sm: 56, md: 64 },
              height: { xs: 48, sm: 56, md: 64 },
              borderRadius: 2,
              p: 0.75,
              border: '1px solid',
              borderColor: 'divider',
              backgroundColor: 'background.paper',
            }}
          >
            <Image
              src="/brand/algolens/algolens-logo.png"
              alt="AlgoLens logo"
              width={64}
              height={64}
              priority
              style={{ width: '100%', height: '100%' }}
            />
          </Box>
          <Typography variant="h2" component="h1">
            AlgoLens
          </Typography>
        </Stack>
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
        <Typography variant="h5" color="text.secondary" sx={{ maxWidth: 860 }}>
          See algorithms differently.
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
          modelId={modelId}
          workshopSpecReady={Boolean(workshopSpecDraft)}
          isBusy={isBusy}
          loadStatus={loadStatus}
          workflowPhase={workflowPhase}
          progressValue={progressValue}
          progressText={progressText}
          error={error}
          validationAttempts={validationAttempts}
          validationCategory={validationCategory}
          validationMessage={validationMessage}
          maxGenerationAttempts={maxGenerationAttempts}
          maxValidationAttempts={maxValidationAttempts}
          validationTelemetry={validationTelemetry}
          qualityRejectionCount={qualityRejectionCount}
          specFreezeFailureCount={specFreezeFailureCount}
          diagnostics={diagnostics}
          runtimeLog={runtimeLog}
          onModelChange={handleModelChange}
          onLoadModel={loadModel}
        />

        <AlgoLensProblemPane
          generateStatus={generateStatus}
          problem={problem}
          canGenerate={canGenerate}
          algorithmId={algorithmId}
          difficulty={difficulty}
          selectedAlgorithm={selectedAlgorithm}
          topic={topic}
          targetHintCount={targetHintCount}
          visibleHintCount={visibleHintCount}
          hintStatus={hintStatus}
          hasReachedHintLimit={hasUnlockedWalkthrough}
          hasSolvedProblem={hasSolvedProblem}
          answerStatus={answerStatus}
          hasAnswer={hasAnswer}
          allHints={allHints}
          answerText={answerText}
          testsStatus={testsStatus}
          testsError={testsError}
          testCases={testCases}
          solutionCode={solutionCode}
          generationDiagnostics={generationDiagnostics}
          generationAttempts={generationAttempts}
          workflowPhase={workflowPhase}
          frozenSpec={frozenSpec}
          validationCategory={validationCategory}
          validationAttempts={validationAttempts}
          validationTelemetry={validationTelemetry}
          qualityRejectionCount={qualityRejectionCount}
          specFreezeFailureCount={specFreezeFailureCount}
          validationMessage={validationMessage}
          workshopChat={workshopChat}
          workshopInput={workshopInput}
          workshopStatus={workshopStatus}
          workshopError={workshopError}
          workshopSpecDraft={workshopSpecDraft}
          onWorkshopInputChange={setWorkshopInput}
          onWorkshopSendMessage={sendWorkshopMessage}
          onWorkshopSeedDefaults={seedWorkshopDefaults}
          onWorkshopStartChallenge={startChallengeFromWorkshop}
          onTopicChange={setTopic}
          onAlgorithmChange={handleAlgorithmChange}
          onDifficultyChange={handleDifficultyChange}
          onReturnToWorkshop={returnToWorkshop}
          onShowNextHint={showNextHint}
          onShowAnswer={showAnswer}
          onRetryTests={retryTests}
          onSolutionCodeChange={setUserSolutionCode}
          onTestRunComplete={handleTestRunComplete}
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
