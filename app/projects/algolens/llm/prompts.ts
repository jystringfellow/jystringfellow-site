import type { GeneratedProblem } from '../generator';
import type { ChallengeSpec } from '../domain/challenge-spec';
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
};

type ImplementationPromptInput = {
  spec: ChallengeSpec;
  algorithmLabel: string;
  retryNote?: string;
};

function formatValue(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function buildWorkshopMessages(chatHistory: LlmMessage[]): LlmMessage[] {
  return [
    {
      role: 'system',
      content: `You are an expert technical curriculum designer. Help the user design a fun, interesting, and clear coding challenge.

CRITICAL RULES:
1. Challenge inputs must pass exactly ONE parameter into the function: solveChallenge(input).
2. If the problem needs multiple items, the single input must be structured (object or nested array).
3. Do not allow conflicting examples.
4. Keep responses concise and collaborative while the user is brainstorming.

When the user says they are happy or wants to start, return exactly one markdown JSON block with this shape:

\`\`\`json
{
  "title": "...",
  "problemStatement": "...",
  "algorithmPattern": "sliding-window",
  "difficulty": "beginner",
  "inputContract": { "type": "array", "shapeDescription": "..." },
  "examples": [
    { "input": [1, 2, 3], "output": 3 }
  ],
  "constraints": ["..."],
  "edgeCases": ["..."]
}
\`\`\`

Do not generate solution code or tests in workshop mode.`,
    },
    ...chatHistory,
  ];
}

export function buildImplementationMessages({
  spec,
  algorithmLabel,
  retryNote = '',
}: ImplementationPromptInput): LlmMessage[] {
  return [
    {
      role: 'system',
      content:
        'You are an elite software engineer. Write a clean canonical JavaScript implementation. Return one strict JSON object only. No markdown fences.',
    },
    {
      role: 'user',
      content: `Analyze this frozen challenge spec and generate code.

SPEC_TITLE: ${spec.title}
SPEC_PROBLEM: ${spec.problemStatement}
SPEC_ALGORITHM_PATTERN: ${spec.algorithmPattern}
SPEC_ALGORITHM_LABEL: ${algorithmLabel}
SPEC_DIFFICULTY: ${spec.difficulty}
SPEC_INPUT_CONTRACT:
type=${spec.inputContract.type}
shape=${spec.inputContract.shapeDescription}
SPEC_EXAMPLES:
${spec.examples.map((example) => `- input=${JSON.stringify(example.input)} output=${JSON.stringify(example.output)}`).join('\n')}
SPEC_CONSTRAINTS:
${spec.constraints.map((constraint) => `- ${constraint}`).join('\n')}
SPEC_EDGE_CASES:
${spec.edgeCases.map((edgeCase) => `- ${edgeCase}`).join('\n')}

Return exactly one JSON object with this shape:
{
  "starterCode": "function solveChallenge(input) {\\n  // TODO\\n  return null;\\n}",
  "referenceSolution": "function solveChallenge(input) {\\n  // implement\\n  return null;\\n}"
}

Rules:
- Both functions must be named solveChallenge.
- Both functions must accept exactly one parameter.
- referenceSolution must satisfy all SPEC_EXAMPLES exactly.
- starterCode must be incomplete and must not already solve the challenge.
- Return valid runnable JavaScript source strings.
- Never use placeholder tokens like "..." as code.
${retryNote}`,
    },
  ];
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
${problem.examples.map((example: string) => `- ${example}`).join('\n')}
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
- Convert each EXAMPLES line into a matching test case first, then add extra edge cases.
- For each example, set args to [inputFromExample] and expected to outputFromExample.
- The tested function signature is solveChallenge(input), so every test args array must have length 1.
- Keep the same input schema as EXAMPLES; do not invent unrelated input types.
- Analyze REFERENCE_SOLUTION to determine how input is used.
- If REFERENCE_SOLUTION reads object properties (for example .duration or .goals), args values must be JSON objects with those exact properties.
- If REFERENCE_SOLUTION treats input values as primitives (numbers or strings), args values must remain primitives.
- expected must equal the value REFERENCE_SOLUTION would compute for each args case.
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
        'You are a concise coding coach. Return exactly one actionable hint sentence, plain text only. No bullets, no markdown, no meta-instructions, and no final answer.',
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
The hint must reference what the student should change next in their current code.
- Compare Reference solution and Student current code by logic structure, not variable naming.
- Identify the first missing logical block or incorrect branch in Student current code.
- Focus the hint on adding or fixing that structural logic (loop condition, state update, boundary check, or branch condition).
- Do not suggest superficial wording edits when logic is already functionally equivalent.
Never echo these instructions or labels like "Problem title", "Problem statement", "Algorithm", "Starter code", "Reference solution", or "Student current code".`,
    },
  ];
}

export function buildAnswerMessages({
  problem,
  algorithmLabel,
}: AnswerPromptInput): LlmMessage[] {
  return [
    {
      role: 'system',
      content:
        'You are an algorithms tutor. Explain the canonical reference solution only. Use strict plain text. Do not critique the student code, do not ask follow-up questions, and do not use markdown formatting, fences, or backticks. Return plain text with two headings only: WALKTHROUGH and SOLUTION_CODE.',
    },
    {
      role: 'user',
      content: `Problem title: ${problem.title}
Problem statement: ${problem.problemStatement}
Algorithm: ${algorithmLabel}
Reference solution:
${problem.solutionCode}

Format the output exactly like this, with empty lines separating sections:
WALKTHROUGH:
1. Step-by-step explanation that matches the reference solution implementation
2. Include boundary cases and state transitions
3. Include time and space complexity

SOLUTION_CODE:
complete JavaScript function implementation (no markdown fences)`,
    },
  ];
}
