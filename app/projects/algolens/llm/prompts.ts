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

type StageAProblemPromptInput = {
  topic: string;
  algorithmLabel: string;
  difficulty: string;
  workshopContext?: string;
  retryNote?: string;
};

type StageBContractPromptInput = {
  title: string;
  problemStatement: string;
  retryNote?: string;
};

type StageCExamplesPromptInput = {
  title: string;
  problemStatement: string;
  inputContractType: string;
  inputContractShapeDescription: string;
  outputContractType: string;
  outputContractShapeDescription: string;
  retryNote?: string;
};

function formatValue(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function buildStageAProblemMessages({
  topic,
  algorithmLabel,
  difficulty,
  workshopContext = '',
  retryNote = '',
}: StageAProblemPromptInput): LlmMessage[] {
  return [
    {
      role: 'system',
      content:
        'You are an expert coding challenge designer. Return plain text only with exactly these headings: TITLE:, PROBLEM_STATEMENT:. Do not return JSON, markdown fences, or code.',
    },
    {
      role: 'user',
      content: `Create a concise coding challenge narrative.

TOPIC: ${topic}
ALGORITHM_LABEL: ${algorithmLabel}
DIFFICULTY: ${difficulty}
WORKSHOP_CONTEXT:
${workshopContext || '- none'}

Rules:
- Deeply weave TOPIC into the title and statement.
- The function contract must conceptually be solveChallenge(input) with one input argument.
- Keep output concise.

Return exactly:
TITLE: ...
PROBLEM_STATEMENT: ...
${retryNote}`,
    },
  ];
}

export function buildStageBContractMessages({
  title,
  problemStatement,
  retryNote = '',
}: StageBContractPromptInput): LlmMessage[] {
  return [
    {
      role: 'system',
      content:
        'You produce strict JSON only. No markdown fences. No commentary.',
    },
    {
      role: 'user',
      content: `Given this challenge narrative, return ONLY a tiny JSON object describing one-input function contract.

TITLE: ${title}
PROBLEM_STATEMENT: ${problemStatement}

Return exactly:
{
  "inputContract": {
    "type": "array | object | string | number | json",
    "shapeDescription": "short human-readable shape"
  },
  "outputContract": {
    "type": "array | object | string | number | boolean | json",
    "shapeDescription": "short human-readable shape"
  },
  "constraints": ["...", "...", "..."]
}

Rules:
- solveChallenge(input) accepts exactly one argument.
- If multiple logical values are required, inputContract.type must be "object".
- outputContract must describe the expected return value type.
- constraints must be 2 to 4 concise strings.
${retryNote}`,
    },
  ];
}

export function buildStageCExamplesMessages({
  title,
  problemStatement,
  inputContractType,
  inputContractShapeDescription,
  outputContractType,
  outputContractShapeDescription,
  retryNote = '',
}: StageCExamplesPromptInput): LlmMessage[] {
  return [
    {
      role: 'system',
      content:
        'You produce strict JSON array only. No markdown fences. No commentary.',
    },
    {
      role: 'user',
      content: `Generate deterministic examples for this challenge.

TITLE: ${title}
PROBLEM_STATEMENT: ${problemStatement}
INPUT_CONTRACT_TYPE: ${inputContractType}
INPUT_CONTRACT_SHAPE: ${inputContractShapeDescription}
OUTPUT_CONTRACT_TYPE: ${outputContractType}
OUTPUT_CONTRACT_SHAPE: ${outputContractShapeDescription}

Return exactly one JSON array with shape:
[
  { "input": ..., "output": ... },
  { "input": ..., "output": ... },
  { "input": ..., "output": ... }
]

Rules:
- Return 3 to 4 examples.
- Inputs must be unique and deterministic.
- Keep array values tiny (max 4 elements) and avoid verbose payloads.
- Must match solveChallenge(input) one-argument schema.
- Outputs must match OUTPUT_CONTRACT_TYPE and OUTPUT_CONTRACT_SHAPE.
${retryNote}`,
    },
  ];
}

export function buildWorkshopMessages(chatHistory: LlmMessage[]): LlmMessage[] {
  return [
    {
      role: 'system',
      content: `You are an expert technical curriculum designer. Help the user design a fun, interesting, and clear coding challenge.

CRITICAL RULES:
1. Challenge inputs must pass exactly ONE parameter into the function: solveChallenge(input).
2. If the problem requires multiple inputs or parameters (for example, an array AND a target sum, size k, threshold, limit, capacity, etc.), they MUST be packaged inside a single input object (for example, { "numbers": [1, 2, 3], "target": 6 } or { "arr": [10, 20], "limit": 15 }). NEVER pass a bare array like [1,2,3] if the problem description expects a target/limit threshold as well, because the function solveChallenge(input) will have no way of accessing that second target/limit variable, causing a RUNTIME_EXCEPTION.
3. Incorporate the user's requested theme/topic deeply and creatively in every turn into the challenge title, scenario, description, and examples (e.g., weave music concepts like tracks, beats, playlists, durations, notes, or tempos directly into the problem statement). Never return generic/bland descriptions that ignore the specified theme.
4. In EVERY SINGLE TURN of your response, you MUST append a complete draft of the JSON challenge spec inside a \`\`\`json ... \`\`\` markdown code block representing your latest workspace state. This is required in every response so the Live Spec Preview panel can render automatically.
5. Do not allow contradicting examples (same input producing different outputs).
6. Keep examples extremely small, lightweight, and concise. Any array in input or output must contain NO MORE than 3 to 6 primitive elements, and never repeat elements or keys endlessly. This prevents token truncation and parse failures.

Every response MUST end with exactly one markdown JSON block with this shape:

\`\`\`json
{
  "title": "...",
  "problemStatement": "...",
  "algorithmPattern": "sliding-window",
  "difficulty": "beginner",
  "inputContract": { "type": "object", "shapeDescription": "{ numbers: Array<number>, target: number }" },
  "outputContract": { "type": "array", "shapeDescription": "Array<number>" },
  "examples": [
    { "input": { "numbers": [1, 2, 3], "target": 3 }, "output": [1, 2] }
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
SPEC_OUTPUT_CONTRACT:
type=${spec.outputContract.type}
shape=${spec.outputContract.shapeDescription}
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
- Both functions must accept exactly one parameter: solveChallenge(input). This is non-negotiable.
- If SPEC_INPUT_CONTRACT or SPEC_EXAMPLES indicates the input is structured as an object/dictionary (e.g. wrapping separate properties like an array, a target sum, size k, limit, or capacity, etc.), both starterCode and referenceSolution MUST access those values as properties of the single 'input' argument (for example, \`const { array, target } = input;\` or \`const { playlist, maxDuration } = input;\`).
- NEVER reference any global or undefined free identifier like \`array\`, \`numbers\`, \`arr\`, \`target\`, \`k\`, etc., without extracting them first from the \`input\` parameter! This is a critical requirement to pass JS compilation/runtime.
- referenceSolution must satisfy all SPEC_EXAMPLES exactly. Double check that returning types (arrays, numbers, etc.) match SPEC_EXAMPLES.
- JavaScript has no built-in Heap or priority queue classes. For algorithms requiring sorting or heaps (like "two-heaps", "top-k-elements", "k-way-merge"), emulate them cleanly using a simple sorted array (e.g., keeping an array sorted via \`.sort((a, b) => a - b)\` or inserting at the correct position) instead of writing complex raw binary tree heap structures. This is highly reliable, robust, correct, and completely avoids syntax bugs!
- For "sliding-window" or "two-pointers" problems, use a standard loop with two indexes to slide the window, keeping a running track of indices, ranges, sum, or a frequency dictionary, returning the correct matching slice/value.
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
