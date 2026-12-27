import React from 'react';
import type { WebLLMEngine } from '../llm/types';
import type { GeneratedProblem } from '../generator';
import type { AlgoLensSessionState } from './useAlgoLensSession';
import {
  buildTestsFromReferenceSolution,
  inferTestsFromExamples,
  looksLowSignalTestSet,
  mergeAndNormalizeTests,
  parseFlexibleTestsPayload,
} from '../domain/test-generation';
import { requestCompletionText } from '../llm/completion';
import { buildTestGenerationMessages } from '../llm/prompts';
import { sanitizeRunnableCode } from '../domain/code-utils';
import type { ProblemTestCase } from '../domain/types';

const minimumTestCount = 4;

export function useAlgoLensTestGeneration(
  problem: GeneratedProblem | null,
  engineRef: React.MutableRefObject<WebLLMEngine | null>,
  testGenerationAttempt: number,
  patchValues: (patch: Partial<AlgoLensSessionState>) => void,
  appendLog: (message: string) => void,
) {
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
          true, // force fallbacks even if loose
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
  }, [appendLog, patchValues, problem, testGenerationAttempt, engineRef]);
}
