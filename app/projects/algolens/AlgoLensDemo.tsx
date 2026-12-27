'use client';

import React from 'react';
import LockIcon from '@mui/icons-material/Lock';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Container from '@mui/material/Container';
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
  type ChallengeSpec,
} from './domain/challenge-spec';
import {
  validateChallengeSpec,
  validateStageExamples,
  validateContractExamplesConsistency,
  type ValidationErrorCategory,
} from './domain/challenge-validator';
import {
  sanitizeRunnableCode,
} from './domain/code-utils';
import {
  parseStageAProblemPayload,
  parseStageBContractPayload,
  parseStageCExamplesPayload,
  type StageContractPayload,
  type StageProblemPayload,
} from './domain/stage-pipeline';
import {
  buildStageLocks,
  stageLocksForContractEdit,
  stageLocksForExamplesEdit,
  stageLocksForProblemEdit,
  withContractLocked,
  withExamplesLocked,
  withImplementationLocked,
  withProblemLocked,
} from './domain/stage-locks';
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
  buildStageAProblemMessages,
  buildStageBContractMessages,
  buildStageCExamplesMessages,
  buildAnswerMessages,
  buildHintMessages,
  buildTestGenerationMessages,
} from './llm/prompts';
import type { LlmMessage } from './llm/types';
import type { WebLLMEngine } from './llm/types';
import { useAlgoLensSession } from './hooks/useAlgoLensSession';
import { useWebLlmWorker } from './hooks/useWebLlmWorker';
import { useAlgoLensTestGeneration } from './hooks/useAlgoLensTestGeneration';

const generationMaxTokens = 1800;
const targetHintCount = 5;
const minimumTestCount = 4;
const maxGenerationAttempts = 4;
const maxValidationAttempts = 3;
const implementationMaxTokens = 2000;

type ImplementationPayload = {
  starterCode: string;
  referenceSolution: string;
};

function containsStandaloneEllipsis(source: string) {
  return /(?:^|\n)\s*\.\.\.\s*;?\s*(?=\n|$)/.test(source);
}

function hasValidSolveChallengeFunction(source: string) {
  const cleanedSource = source.replace(/\/\*[\s\S]*?\*\/|([^\\:]|^)\/\/.*$/gm, '$1');

  let parametersText: string | null = null;
  const standardMatch = cleanedSource.match(/function\s+solveChallenge\s*\(([^)]*)\)/);
  const arrowMatch = cleanedSource.match(/(?:const|let|var)\s+solveChallenge\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/);
  const implicitArrowMatch = cleanedSource.match(/(?:const|let|var)\s+solveChallenge\s*=\s*(?:async\s*)?([A-Za-z_$][\w$]*)\s*=>/);
  const functionExpressionMatch = cleanedSource.match(/(?:const|let|var)\s+solveChallenge\s*=\s*(?:async\s*)?function\s*\(([^)]*)\)/);

  if (standardMatch) {
    parametersText = standardMatch[1];
  } else if (arrowMatch) {
    parametersText = arrowMatch[1];
  } else if (implicitArrowMatch) {
    parametersText = implicitArrowMatch[1];
  } else if (functionExpressionMatch) {
    parametersText = functionExpressionMatch[1];
  }

  if (parametersText === null) {
    return false;
  }

  const parameterCount = parametersText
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

  const block = raw.slice(firstBrace, lastBrace + 1);

  try {
    let parsed: any;
    try {
      parsed = JSON.parse(block);
    } catch {
      try {
        parsed = new Function(`return (${block});`)();
      } catch {
        return null;
      }
    }

    if (!parsed || typeof parsed !== 'object') {
      return null;
    }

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

function deriveEdgeCasesFromExamples(examples: ChallengeSpec['examples']) {
  if (!examples.length) {
    return [
      'Handle minimal valid input without throwing.',
      'Return deterministic output for repeated runs.',
      'Avoid mutating the caller-provided input.',
    ];
  }

  const sortedBySerializedSize = [...examples].sort((a, b) => {
    const aSize = JSON.stringify(a.input).length;
    const bSize = JSON.stringify(b.input).length;
    return aSize - bSize;
  });

  const smallestExample = sortedBySerializedSize[0];
  const largestExample = sortedBySerializedSize[sortedBySerializedSize.length - 1];

  return [
    `Handle minimal shapes similar to ${JSON.stringify(smallestExample.input)}.`,
    `Handle upper-bound shapes similar to ${JSON.stringify(largestExample.input)}.`,
    'Return deterministic output for structurally similar unseen inputs.',
  ];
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
    stageLocks,
    stageProblemDraft,
    stageContractDraft,
    stageOutputContractDraft,
    stageConstraintsDraft,
    stageExamplesDraft,
    stageError,
    stageNotice,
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

  const resetStagePipelineState = React.useCallback(() => {
    patchValues({
      stageLocks: buildStageLocks(),
      stageProblemDraft: null,
      stageContractDraft: null,
      stageOutputContractDraft: null,
      stageConstraintsDraft: [],
      stageExamplesDraft: [],
      stageError: '',
      stageNotice: '',
    });
  }, [patchValues]);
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
    [updateValue],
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

  const { engineRef, workerRef, loadModel, unloadModel } = useWebLlmWorker(
    modelId,
    state,
    patchValues,
    appendLog,
    refreshDiagnostics,
  );

  useAlgoLensTestGeneration(
    problem,
    engineRef,
    testGenerationAttempt,
    patchValues,
    appendLog,
  );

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
    };
  }, [appendLog, refreshDiagnostics]);

  const handleAlgorithmChange = (event: SelectChangeEvent) => {
    setAlgorithmId(event.target.value as AlgorithmId);
  };

  const handleDifficultyChange = (event: SelectChangeEvent) => {
    setDifficulty(event.target.value as Difficulty);
  };

  const handleModelChange = (event: SelectChangeEvent) => {
    unloadModel();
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
      stageLocks: buildStageLocks(),
      stageProblemDraft: null,
      stageContractDraft: null,
      stageOutputContractDraft: null,
      stageConstraintsDraft: [],
      stageExamplesDraft: [],
      stageError: '',
      stageNotice: '',
    });
  };

  const sendWorkshopMessage = async () => {
    const trimmedInput = workshopInput.trim();
    if (!trimmedInput) {
      return;
    }

    if (!engineRef.current) {
      setWorkshopError('Load the local model before using the Algo-Assistant.');
      return;
    }

    const nextHistory: LlmMessage[] = [
      ...workshopChat,
      {
        role: 'user',
        content: trimmedInput,
      },
    ];

    patchValues({
      workshopChat: nextHistory,
      workshopInput: '',
      workshopStatus: 'generating',
      workshopError: '',
      stageError: '',
    });

    try {
      if (workflowPhase === 'workshop-problem' && stageProblemDraft) {
        const response = await requestCompletionText(engineRef.current, {
          messages: buildStageAProblemMessages({
            topic: topic.trim() || 'general',
            algorithmLabel: selectedAlgorithm.label,
            difficulty,
            workshopContext: `${stageProblemDraft.problemStatement}\nUser feedback: ${trimmedInput}`,
          }),
          temperature: 0.35,
          maxTokens: 420,
        });

        const parsed = parseStageAProblemPayload(response);
        if (!parsed) {
          throw new Error('Could not revise problem statement. Try a more specific request.');
        }

        patchValues({
          stageProblemDraft: parsed,
          workshopStatus: 'idle',
          stageNotice: 'Problem statement revised.',
          workshopChat: [
            ...nextHistory,
            { role: 'assistant', content: `Updated problem statement: ${parsed.title}` },
          ],
        });
        return;
      }

      if (workflowPhase === 'workshop-contract' && stageProblemDraft) {
        const response = await requestCompletionText(engineRef.current, {
          messages: buildStageBContractMessages({
            title: stageProblemDraft.title,
            problemStatement: `${stageProblemDraft.problemStatement}\nUser feedback: ${trimmedInput}`,
          }),
          temperature: 0.2,
          maxTokens: 320,
        });

        const parsed = parseStageBContractPayload(response);
        if (!parsed) {
          throw new Error('Could not revise contract. Try clarifying the expected input/output shape.');
        }

        patchValues({
          stageContractDraft: parsed.inputContract,
          stageOutputContractDraft: parsed.outputContract,
          stageConstraintsDraft: parsed.constraints,
          workshopStatus: 'idle',
          stageNotice: 'Input/output contract revised.',
          workshopChat: [
            ...nextHistory,
            {
              role: 'assistant',
              content: `Updated contract: input ${parsed.inputContract.type}, output ${parsed.outputContract.type}.`,
            },
          ],
        });
        return;
      }

      if (
        workflowPhase === 'workshop-examples' &&
        stageProblemDraft &&
        stageContractDraft &&
        stageOutputContractDraft
      ) {
        const response = await requestCompletionText(engineRef.current, {
          messages: buildStageCExamplesMessages({
            title: stageProblemDraft.title,
            problemStatement: `${stageProblemDraft.problemStatement}\nUser feedback: ${trimmedInput}`,
            inputContractType: stageContractDraft.type,
            inputContractShapeDescription: stageContractDraft.shapeDescription,
            outputContractType: stageOutputContractDraft.type,
            outputContractShapeDescription: stageOutputContractDraft.shapeDescription,
          }),
          temperature: 0.2,
          maxTokens: 360,
        });

        const parsed = parseStageCExamplesPayload(response);
        if (!parsed) {
          throw new Error('Could not revise examples. Ask for smaller or more deterministic cases.');
        }

        patchValues({
          stageExamplesDraft: parsed,
          workshopStatus: 'idle',
          stageNotice: 'Example set revised.',
          workshopChat: [
            ...nextHistory,
            { role: 'assistant', content: `Updated ${parsed.length} example cases for review.` },
          ],
        });
        return;
      }

      patchValues({
        workshopStatus: 'idle',
        workshopChat: [
          ...nextHistory,
          {
            role: 'assistant',
            content:
              'Set your topic, algorithm, and difficulty, then click Get Started to generate the problem statement.',
          },
        ],
      });
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : 'Assistant refinement failed.';
      patchValues({
        workshopStatus: 'error',
        workshopError: message,
        stageError: message,
      });
      appendLog(`Assistant refinement failed: ${message}`);
    }
  };

  const returnToWorkshop = () => {
    resetStagePipelineState();
    patchValues({
      workflowPhase: 'workshop',
      generateStatus: 'idle',
      error: '',
      validationCategory: '',
      validationMessage: '',
      stageError: '',
      stageNotice: '',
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
        workflowPhase: 'implementation-review',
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
    if (!topic.trim()) {
      setWorkshopError('Enter a topic or theme before clicking Get Started.');
      return;
    }

    if (!engineRef.current) {
      setWorkshopError('Load the local model before starting staged generation.');
      return;
    }

    resetStagePipelineState();
    patchValues({
      workflowPhase: 'workshop-problem',
      workshopError: '',
      stageError: '',
      stageNotice: '',
      frozenSpec: null,
      problem: null,
    });

    try {
      setGenerateStatus('generating');
      const retryNotes = [
        '',
        'Previous output did not strictly follow the TITLE / PROBLEM_STATEMENT / EDGE_CASES format. Fix formatting and keep it concise.',
        'Previous output still failed formatting checks. Return only the required headings and plain text content.',
      ];

      let parsedStageProblem: StageProblemPayload | null = null;

      for (let attempt = 0; attempt < retryNotes.length; attempt += 1) {
        const response = await requestCompletionText(engineRef.current, {
          messages: buildStageAProblemMessages({
            topic: topic.trim() || 'general',
            algorithmLabel: selectedAlgorithm.label,
            difficulty,
            workshopContext:
              workshopChat.slice(-3).map((entry) => entry.content).join('\n'),
            retryNote: retryNotes[attempt],
          }),
          temperature: 0.4,
          maxTokens: 420,
        });

        parsedStageProblem = parseStageAProblemPayload(response);
        if (parsedStageProblem) {
          appendLog(`Stage A accepted on attempt ${attempt + 1}.`);
          break;
        }
      }

      const stageProblem =
        parsedStageProblem ?? {
          title: `${topic.trim()} ${selectedAlgorithm.label} challenge`,
          problemStatement: `Design a ${difficulty} ${selectedAlgorithm.label} challenge themed around ${topic.trim()}.`,
        };

      patchValues({
        stageProblemDraft: stageProblem,
        workflowPhase: 'workshop-problem',
        stageError: '',
        stageNotice: parsedStageProblem
          ? 'Stage A accepted. Problem statement draft is ready to lock.'
          : 'Stage A used workshop fallback content. Review before locking.',
      });
      if (!parsedStageProblem) {
        appendLog('Stage A response was weak; fell back to workshop spec narrative.');
      }
      appendLog('Stage A complete. Review and lock problem statement.');
      setGenerateStatus('idle');
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : 'Stage A generation failed.';
      setGenerateStatus('error');
      setError(message);
      patchValues({
        workflowPhase: 'workshop-problem',
        stageError: message,
        stageNotice: '',
      });
      appendLog(`Stage A failed: ${message}`);
    }
  };

  const lockStageProblem = async () => {
    if (!stageProblemDraft || !engineRef.current) {
      return;
    }

    patchValues({
      stageLocks: withProblemLocked(stageLocks),
      workflowPhase: 'workshop-contract',
      stageError: '',
      stageNotice: '',
    });

    try {
      setGenerateStatus('generating');
      const retryNotes = [
        '',
        'Previous contract JSON was invalid or incomplete. Return only strict JSON with inputContract, outputContract, and 2-4 constraints.',
        'Previous contract still failed parsing. Keep JSON tiny and valid.',
      ];

      let parsedContractPayload: StageContractPayload | null = null;

      for (let attempt = 0; attempt < retryNotes.length; attempt += 1) {
        const response = await requestCompletionText(engineRef.current, {
          messages: buildStageBContractMessages({
            title: stageProblemDraft.title,
            problemStatement: stageProblemDraft.problemStatement,
            retryNote: retryNotes[attempt],
          }),
          temperature: 0.2,
          maxTokens: 320,
        });

        parsedContractPayload = parseStageBContractPayload(response);
        if (parsedContractPayload) {
          appendLog(`Stage B accepted on attempt ${attempt + 1}.`);
          break;
        }
      }

      const contractPayload =
        parsedContractPayload ?? null;

      if (!contractPayload) {
        throw new Error('Stage B failed to produce a valid contract payload.');
      }

      patchValues({
        stageContractDraft: contractPayload.inputContract,
        stageOutputContractDraft: contractPayload.outputContract,
        stageConstraintsDraft: contractPayload.constraints,
        workflowPhase: 'workshop-contract',
        stageError: '',
        stageNotice: parsedContractPayload
          ? 'Stage B accepted. Contract draft is ready to lock.'
          : 'Stage B used workshop fallback contract. Review before locking.',
      });
      if (!parsedContractPayload) {
        appendLog('Stage B response was weak; fell back to workshop input contract.');
      }
      appendLog('Stage B complete. Review and lock input/output contract.');
      setGenerateStatus('idle');
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : 'Stage B generation failed.';
      setGenerateStatus('error');
      setError(message);
      patchValues({
        workflowPhase: 'workshop-contract',
        stageError: message,
        stageNotice: '',
      });
      appendLog(`Stage B failed: ${message}`);
    }
  };

  const lockStageContract = async () => {
    if (
      !stageProblemDraft ||
      !stageContractDraft ||
      !stageOutputContractDraft ||
      !engineRef.current
    ) {
      return;
    }

    patchValues({
      stageLocks: withContractLocked(stageLocks),
      workflowPhase: 'workshop-examples',
      stageError: '',
      stageNotice: '',
    });

    try {
      setGenerateStatus('generating');
      const retryNotes = [
        '',
        'Previous examples were malformed or low-quality. Return a strict JSON array with 3-4 deterministic, unique input/output examples.',
        'Previous examples still failed checks. Keep array lengths tiny and outputs deterministic.',
      ];

      let parsedExamplesPayload: ChallengeSpec['examples'] | null = null;

      for (let attempt = 0; attempt < retryNotes.length; attempt += 1) {
        const response = await requestCompletionText(engineRef.current, {
          messages: buildStageCExamplesMessages({
            title: stageProblemDraft.title,
            problemStatement: stageProblemDraft.problemStatement,
            inputContractType: stageContractDraft.type,
            inputContractShapeDescription: stageContractDraft.shapeDescription,
            outputContractType: stageOutputContractDraft.type,
            outputContractShapeDescription: stageOutputContractDraft.shapeDescription,
            retryNote: retryNotes[attempt],
          }),
          temperature: 0.2,
          maxTokens: 360,
        });

        const candidateExamples = parseStageCExamplesPayload(response);
        if (!candidateExamples) {
          continue;
        }

        const stageExamplesError = validateStageExamples(candidateExamples, {
          minExamples: 3,
          maxExamples: 4,
        });
        if (stageExamplesError) {
          appendLog(
            `Stage C example-set error on attempt ${attempt + 1}: ${stageExamplesError}`,
          );
          continue;
        }

        const contractConsistencyError = validateContractExamplesConsistency(
          stageContractDraft,
          stageOutputContractDraft,
          candidateExamples,
        );
        if (contractConsistencyError) {
          appendLog(
            `Stage C contract mismatch on attempt ${attempt + 1}: ${contractConsistencyError}`,
          );
          continue;
        }

        parsedExamplesPayload = candidateExamples;
        appendLog(`Stage C accepted on attempt ${attempt + 1}.`);
        break;
      }

      const examplesPayload =
        parsedExamplesPayload ?? null;

      if (!examplesPayload) {
        throw new Error('Stage C failed to produce deterministic examples.');
      }

      patchValues({
        stageExamplesDraft: examplesPayload,
        workflowPhase: 'workshop-examples',
        stageError: '',
        stageNotice: parsedExamplesPayload
          ? 'Stage C accepted. Examples are ready to lock.'
          : 'Stage C used workshop fallback examples. Review before locking.',
      });
      if (!parsedExamplesPayload) {
        appendLog('Stage C response was weak; fell back to workshop examples.');
      }
      appendLog('Stage C complete. Review and lock deterministic examples.');
      setGenerateStatus('idle');
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : 'Stage C generation failed.';
      setGenerateStatus('error');
      setError(message);
      patchValues({
        workflowPhase: 'workshop-examples',
        stageError: message,
        stageNotice: '',
      });
      appendLog(`Stage C failed: ${message}`);
    }
  };

  const lockStageExamples = async () => {
    if (
      !stageProblemDraft ||
      !stageContractDraft ||
      !stageOutputContractDraft ||
      stageExamplesDraft.length === 0
    ) {
      return;
    }

    const stageExamplesError = validateStageExamples(stageExamplesDraft, {
      minExamples: 3,
      maxExamples: 4,
    });
    if (stageExamplesError) {
      setWorkshopError(`Cannot lock examples: ${stageExamplesError}`);
      patchValues({ stageError: stageExamplesError, stageNotice: '' });
      return;
    }

    const contractConsistencyError = validateContractExamplesConsistency(
      stageContractDraft,
      stageOutputContractDraft,
      stageExamplesDraft,
    );
    if (contractConsistencyError) {
      setWorkshopError(`Cannot lock examples: ${contractConsistencyError}`);
      patchValues({ stageError: contractConsistencyError, stageNotice: '' });
      return;
    }

    patchValues({
      stageLocks: withExamplesLocked(stageLocks),
      workflowPhase: 'spec-freeze',
      workshopError: '',
      stageError: '',
      stageNotice: 'Stage C locked. Generating implementation from frozen spec.',
    });

    const finalSpec: ChallengeSpec = {
      version: '2026.1',
      title: stageProblemDraft.title,
      problemStatement: stageProblemDraft.problemStatement,
      algorithmPattern: selectedAlgorithm.id,
      difficulty,
      inputContract: stageContractDraft,
      outputContract: stageOutputContractDraft,
      examples: stageExamplesDraft,
      constraints: stageConstraintsDraft.length
        ? stageConstraintsDraft
        : ['Implement solveChallenge(input) with a single input argument.'],
      edgeCases: deriveEdgeCasesFromExamples(stageExamplesDraft),
    };

    await generateProblemFromSpec(finalSpec);
  };

  const lockImplementationReview = () => {
    patchValues({
      stageLocks: withImplementationLocked(stageLocks),
      workflowPhase: 'ide-ready',
      stageNotice: 'All locks complete. IDE unlocked.',
    });
    appendLog('Implementation locked. IDE is now unlocked.');
  };

  const editBackToProblemStage = () => {
    patchValues({
      stageLocks: stageLocksForProblemEdit(),
      stageContractDraft: null,
      stageOutputContractDraft: null,
      stageConstraintsDraft: [],
      stageExamplesDraft: [],
      workflowPhase: 'workshop-problem',
      validationCategory: '',
      validationMessage: '',
      frozenSpec: null,
      problem: null,
      stageError: '',
      stageNotice: '',
    });
    appendLog('Moved back to Stage A. Downstream locks were reset.');
  };

  const editBackToContractStage = () => {
    patchValues({
      stageLocks: stageLocksForContractEdit(),
      stageExamplesDraft: [],
      workflowPhase: 'workshop-contract',
      validationCategory: '',
      validationMessage: '',
      frozenSpec: null,
      problem: null,
      stageError: '',
      stageNotice: '',
    });
    appendLog('Moved back to Stage B. Example and implementation locks were reset.');
  };

  const editBackToExamplesStage = () => {
    patchValues({
      stageLocks: stageLocksForExamplesEdit(),
      workflowPhase: 'workshop-examples',
      validationCategory: '',
      validationMessage: '',
      frozenSpec: null,
      problem: null,
      stageError: '',
      stageNotice: '',
    });
    appendLog('Moved back to Stage C. Implementation lock was reset.');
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
          form. If WebGPU is unavailable, AlgoLens keeps everything local and
          simply prevents model-driven challenge generation.
        </Typography>
      </Box>

      <Grid container spacing={3.5} alignItems="stretch">
        <AlgoLensControlCard
          modelId={modelId}
          isBusy={isBusy}
          loadStatus={loadStatus}
          workflowPhase={workflowPhase}
          stageLocks={stageLocks}
          progressValue={progressValue}
          progressText={progressText}
          error={error}
          diagnostics={diagnostics}
          runtimeLog={runtimeLog}
          onModelChange={handleModelChange}
          onLoadModel={loadModel}
        />

        {loadStatus !== 'ready' ? (
          <Grid item xs={12} md={8}>
            <Card variant="outlined" sx={{ minHeight: 340 }}>
              <CardContent>
                <Stack spacing={1.25}>
                  <Typography variant="h5" component="h2">
                    Load a Local Model to Continue
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Select a model in the left panel, then click Load local model.
                    Once WebLLM is ready, AlgoLens will unlock staged workshop
                    authoring and the IDE flow.
                  </Typography>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ) : (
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
            stageError={stageError}
            stageNotice={stageNotice}
            stageProblemDraft={stageProblemDraft}
            stageContractDraft={stageContractDraft}
            stageOutputContractDraft={stageOutputContractDraft}
            stageExamplesDraft={stageExamplesDraft}
            stageLocks={stageLocks}
            onWorkshopInputChange={setWorkshopInput}
            onWorkshopSendMessage={sendWorkshopMessage}
            onWorkshopStartChallenge={startChallengeFromWorkshop}
            onLockStageProblem={lockStageProblem}
            onLockStageContract={lockStageContract}
            onLockStageExamples={lockStageExamples}
            onLockImplementationReview={lockImplementationReview}
            onRetryStageProblem={startChallengeFromWorkshop}
            onRetryStageContract={lockStageProblem}
            onRetryStageExamples={lockStageContract}
            onEditBackToProblemStage={editBackToProblemStage}
            onEditBackToContractStage={editBackToContractStage}
            onEditBackToExamplesStage={editBackToExamplesStage}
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
        )}
      </Grid>
    </Container>
  );
}
