import type { GeneratedProblem } from '../generator';
import type { LlmMessage } from './types';

type PromptTestCase = {
  description: string;
  args: unknown[];
  expected: unknown;
};

type TestGenerationPromptInput = {
  problem: GeneratedProblem;
  referenceSolution: string;
  existingTests: PromptTestCase[];
  minimumTestCount: number;
  retryNote?: string;
};

type HintPromptInput = {
  problem: GeneratedProblem;
  algorithmLabel: string;
  userSolutionCode: string;
  allHints: string[];
};

type AnswerPromptInput = {
  problem: GeneratedProblem;
  algorithmLabel: string;
  userSolutionCode: string;
};

function formatValue(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function buildTestGenerationMessages({
  problem,
  referenceSolution,
  existingTests,
  minimumTestCount,
  retryNote = '',
}: TestGenerationPromptInput): LlmMessage[] {
  return [
    {
      role: 'system',
      content:
        'You produce high-quality JavaScript tests. Return strict JSON array only. No markdown fences.',
    },
    {
      role: 'user',
      content: `Create tests for this coding problem.

TITLE: ${problem.title}
PROBLEM: ${problem.problemStatement}
EXAMPLES:
${problem.examples.map((example) => `- ${example}`).join('\n')}
STARTER_CODE:
${problem.starterCode}
REFERENCE_SOLUTION:
${referenceSolution || 'not available'}
EXISTING_TESTS:
${existingTests.length > 0 ? existingTests.map((test) => `- ${test.description}: args=${formatValue(test.args)} expected=${formatValue(test.expected)}`).join('\n') : '- none'}

Return one JSON array only with this exact shape:
[
  {
    "description": "...",
    "args": [ ... ],
    "expected": ...
  }
]

Rules:
- Return at least ${minimumTestCount} test objects.
- Use JSON literals only (numbers, strings, booleans, arrays, objects).
- Never use bare identifiers like Song1; use quoted strings instead.
- Ensure each test has valid parseable args and expected value.
- Make tests varied enough to catch incorrect implementations.
- args must always be an array, even for one function parameter.
${retryNote}

Do not include explanations.`,
    },
  ];
}

export function buildHintMessages({
  problem,
  algorithmLabel,
  userSolutionCode,
  allHints,
}: HintPromptInput): LlmMessage[] {
  return [
    {
      role: 'system',
      content:
        'You are a concise coding coach. Return one short hint only. No numbering, no markdown, and do not reveal the final answer.',
    },
    {
      role: 'user',
      content: `Problem title: ${problem.title}
Problem statement: ${problem.problemStatement}
Algorithm: ${algorithmLabel}
Starter code:
${problem.starterCode}
Reference solution:
${problem.solutionCode}
Student current code:
${userSolutionCode || problem.starterCode}
Previously shown hints:
${allHints.length > 0 ? allHints.map((hint) => `- ${hint}`).join('\n') : '- none'}

Generate one new hint that is different from previous hints and reveals only the next small step.
The hint must reference what the student should change next in their current code.`,
    },
  ];
}

export function buildAnswerMessages({
  problem,
  algorithmLabel,
  userSolutionCode,
}: AnswerPromptInput): LlmMessage[] {
  return [
    {
      role: 'system',
      content:
        'You are an algorithms tutor. Return concise plain text with two headings only: WALKTHROUGH and SOLUTION_CODE.',
    },
    {
      role: 'user',
      content: `Problem title: ${problem.title}
Problem statement: ${problem.problemStatement}
Algorithm: ${algorithmLabel}
Student current code:
${userSolutionCode || problem.starterCode}
Reference solution:
${problem.solutionCode}

Return:
WALKTHROUGH:
step-by-step explanation with complexity

SOLUTION_CODE:
complete JavaScript function implementation (no markdown fences)`,
    },
  ];
}
