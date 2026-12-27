import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitTopLevelCommaSeparated, looksLowSignalTestSet } from '../app/projects/algolens/domain/test-generation.ts';
import {
  validateChallengeSpec,
  checkStaticContradictions,
  validateStageExamples,
  validateContractExamplesConsistency,
} from '../app/projects/algolens/domain/challenge-validator.ts';
import { parseWorkshopSpec } from '../app/projects/algolens/domain/challenge-spec.ts';
import type { ChallengeSpec } from '../app/projects/algolens/domain/challenge-spec.ts';
import type { ProblemTestCase } from '../app/projects/algolens/domain/types.ts';

test('splitTopLevelCommaSeparated - simple values', () => {
  const result = splitTopLevelCommaSeparated('1, 2, "hello"');
  assert.deepEqual(result, ['1', '2', '"hello"']);
});

test('splitTopLevelCommaSeparated - bracket complexity & coordinates', () => {
  const result = splitTopLevelCommaSeparated('[1, [2, 3]], {"x": 1, "y": 2}');
  assert.deepEqual(result, ['[1, [2, 3]]', '{"x": 1, "y": 2}']);
});

test('splitTopLevelCommaSeparated - double-escaped quotes', () => {
  const result = splitTopLevelCommaSeparated('"hello, \\"world\\"", 42');
  assert.deepEqual(result, ['"hello, \\"world\\""', '42']);
});

test('looksLowSignalTestSet - detects empty set', () => {
  assert.equal(looksLowSignalTestSet([]), true);
});

test('looksLowSignalTestSet - detects identity echo (expected matches args[0])', () => {
  const testCases: ProblemTestCase[] = [
    { description: 'Test 1', args: [[1, 2]], expected: [1, 2] },
    { description: 'Test 2', args: [[3, 4]], expected: [3, 4] },
    { description: 'Test 3', args: [[5, 6]], expected: [5, 6] },
  ];
  assert.equal(looksLowSignalTestSet(testCases), true);
});

test('looksLowSignalTestSet - detects first-element projection collapse', () => {
  const testCases: ProblemTestCase[] = [
    { description: 'Test 1', args: [[1, 2]], expected: 1 },
    { description: 'Test 2', args: [[3, 4]], expected: 3 },
    { description: 'Test 3', args: [[5, 6]], expected: 5 },
  ];
  assert.equal(looksLowSignalTestSet(testCases), true);
});

test('looksLowSignalTestSet - detects default-like identical output loop', () => {
  const testCases: ProblemTestCase[] = [
    { description: 'Test 1', args: [1], expected: 0 },
    { description: 'Test 2', args: [2], expected: 0 },
  ];
  assert.equal(looksLowSignalTestSet(testCases), true);
});

test('looksLowSignalTestSet - keeps non-low-signal sets active', () => {
  const testCases: ProblemTestCase[] = [
    { description: 'Test 1', args: [2], expected: 4 },
    { description: 'Test 2', args: [3], expected: 9 },
  ];
  assert.equal(looksLowSignalTestSet(testCases), false);
});

test('checkStaticContradictions - detects conflicting examples', () => {
  const badExamples = [
    { input: [1, 2], output: 3 },
    { input: [1, 2], output: 4 },
  ];
  const contradiction = checkStaticContradictions(badExamples);
  assert.ok(contradiction);
  assert.match(contradiction, /Contradicting outputs/);

  const goodExamples = [
    { input: [1, 2], output: 3 },
    { input: [3, 4], output: 7 },
  ];
  assert.equal(checkStaticContradictions(goodExamples), null);
});

test('validateChallengeSpec - validates signature constraints', () => {
  const spec: ChallengeSpec = {
    version: '2026.1',
    title: 'Sum algorithm',
    problemStatement: 'Sum two numbers passed in an array as a single input.',
    algorithmPattern: 'sliding-window',
    difficulty: 'beginner',
    inputContract: {
      type: 'array',
      shapeDescription: 'array of integers',
    },
    outputContract: {
      type: 'number',
      shapeDescription: 'single number',
    },
    examples: [
      { input: [1, 2], output: 3 },
    ],
    constraints: [],
    edgeCases: [],
  };

  // Missing single parameter or wrong function name
  const badSolutionCode = `
    function randomFn(x, y) {
      return x + y;
    }
  `;

  const validation = validateChallengeSpec(spec, badSolutionCode);
  assert.equal(validation.success, false);
  assert.equal(validation.errorCategory, 'SIGNATURE_INVALID');
});

test('validateChallengeSpec - validates execution output mismatch', () => {
  const spec: ChallengeSpec = {
    version: '2026.1',
    title: 'Sum algorithm',
    problemStatement: 'Sum two numbers passed in an array as a single input.',
    algorithmPattern: 'sliding-window',
    difficulty: 'beginner',
    inputContract: {
      type: 'array',
      shapeDescription: 'array of integers',
    },
    outputContract: {
      type: 'number',
      shapeDescription: 'single number',
    },
    examples: [
      { input: [1, 2], output: 3 },
    ],
    constraints: [],
    edgeCases: [],
  };

  const solutionCode = `
    function solveChallenge(input) {
      return input[0] + input[1] + 1; // broken sum logic
    }
  `;

  const validation = validateChallengeSpec(spec, solutionCode);
  assert.equal(validation.success, false);
  assert.equal(validation.errorCategory, 'OUTPUT_MISMATCH');
});

test('validateChallengeSpec - success case', () => {
  const spec: ChallengeSpec = {
    version: '2026.1',
    title: 'Sum algorithm',
    problemStatement: 'Sum two numbers passed in an array as a single input.',
    algorithmPattern: 'sliding-window',
    difficulty: 'beginner',
    inputContract: {
      type: 'array',
      shapeDescription: 'array of integers',
    },
    outputContract: {
      type: 'number',
      shapeDescription: 'single number',
    },
    examples: [
      { input: [1, 2], output: 3 },
    ],
    constraints: [],
    edgeCases: [],
  };

  const solutionCode = `
    function solveChallenge(input) {
      return input[0] + input[1];
    }
  `;

  const validation = validateChallengeSpec(spec, solutionCode);
  assert.equal(validation.success, true);
});

test('validateChallengeSpec - arrow function support', () => {
  const spec: ChallengeSpec = {
    version: '2026.1',
    title: 'Sum algorithm',
    problemStatement: 'Sum two numbers passed in an array as a single input.',
    algorithmPattern: 'sliding-window',
    difficulty: 'beginner',
    inputContract: {
      type: 'array',
      shapeDescription: 'array of integers',
    },
    outputContract: {
      type: 'number',
      shapeDescription: 'single number',
    },
    examples: [
      { input: [1, 2], output: 3 },
    ],
    constraints: [],
    edgeCases: [],
  };

  const solutionCode = `
    const solveChallenge = (input) => {
      return input[0] + input[1];
    };
  `;

  const validation = validateChallengeSpec(spec, solutionCode);
  assert.equal(validation.success, true);
});

test('parseWorkshopSpec - handles loose JSON, snake_case properties, and alternate keys', () => {
  const rawResponse = `
    Here is the draft spec:
    \`\`\`json
    {
      "challenge_title": "My Fancy Challenge",
      "problem_statement": "Reverse the input string",
      "algorithm_pattern": "two-pointers",
      "difficulty": "easy",
      "input_contract": {
        "inputType": "string",
        "shape_description": "A single string"
      },
      "examples": [
        { "input": "hello", "expected": "olleh" },
      ], // trailing comma and comment in JSON!
      "constraints": [
        "String length between 0 and 100"
      ],
      "edge_cases": [
        "Empty string"
      ]
    }
    \`\`\`
  `;

  const parsed = parseWorkshopSpec(rawResponse, 'sliding-window', 'beginner');
  assert.ok(parsed);
  assert.equal(parsed.title, 'My Fancy Challenge');
  assert.equal(parsed.problemStatement, 'Reverse the input string');
  assert.equal(parsed.algorithmPattern, 'two-pointers');
  assert.equal(parsed.difficulty, 'beginner'); // 'easy' normalized to 'beginner'
  assert.equal(parsed.inputContract.type, 'string');
  assert.equal(parsed.inputContract.shapeDescription, 'A single string');
  assert.equal(parsed.outputContract.type, 'string');
  assert.equal(parsed.examples.length, 1);
  assert.equal(parsed.examples[0].input, 'hello');
  assert.equal(parsed.examples[0].output, 'olleh');
  assert.deepEqual(parsed.constraints, ['String length between 0 and 100']);
  assert.deepEqual(parsed.edgeCases, ['Empty string']);
});

test('parseWorkshopSpec - falls back to robust markdown parsing when JSON is missing', () => {
  const rawMarkdown = `
    # Music Coding Challenge

    **Theme:** Music
    **Algorithm Pattern:** Sliding Window
    **Difficulty:** Intermediate

    **Problem Statement:**
    Find the maximum duration of a song subarray that can be played in a continuous stream of beat tracks.

    **Examples:**
    * **Valid Input:** [1, 2, 3, 4, 5], **Output:** 6
    * **Valid Input:** [10, 20, 30], **Output:** 30

    **Constraints:**
    * Track size plays sequentially.
    * Limit exceeds 1.

    **Edge Cases:**
    * Minimal arrays.
  `;

  const parsed = parseWorkshopSpec(rawMarkdown, 'sliding-window', 'intermediate');
  assert.ok(parsed);
  assert.equal(parsed.title, 'Music Coding Challenge');
  assert.equal(parsed.problemStatement, 'Find the maximum duration of a song subarray that can be played in a continuous stream of beat tracks.');
  assert.equal(parsed.algorithmPattern, 'sliding-window');
  assert.equal(parsed.difficulty, 'intermediate');
  // Notice that sliding-window + array inputs must get restructured to object!
  assert.equal(parsed.inputContract.type, 'object');
  assert.equal(parsed.outputContract.type, 'number');
  assert.equal(parsed.examples.length, 2);
  assert.deepEqual(parsed.examples[0].input, { array: [1, 2, 3, 4, 5], target: 6 });
  assert.deepEqual(parsed.examples[1].input, { array: [10, 20, 30], target: 30 });
  assert.deepEqual(parsed.constraints, ['Track size plays sequentially.', 'Limit exceeds 1.']);
  assert.deepEqual(parsed.edgeCases, ['Minimal arrays.']);
});

test('validateStageExamples - enforces min and unique deterministic inputs', () => {
  const tooSmall = validateStageExamples([
    { input: 1, output: 2 },
    { input: 2, output: 4 },
  ]);
  assert.match(tooSmall ?? '', /at least 3 examples/i);

  const duplicateInput = validateStageExamples([
    { input: [1, 2], output: 3 },
    { input: [1, 2], output: 3 },
    { input: [2, 3], output: 5 },
  ]);
  assert.match(duplicateInput ?? '', /duplicate input/i);

  const valid = validateStageExamples([
    { input: [1, 2], output: 3 },
    { input: [2, 3], output: 5 },
    { input: [3, 4], output: 7 },
  ]);
  assert.equal(valid, null);
});

test('validateContractExamplesConsistency - enforces inputContract.type alignment', () => {
  const mismatch = validateContractExamplesConsistency(
    {
      type: 'object',
      shapeDescription: '{ values: number[] }',
    },
    {
      type: 'number',
      shapeDescription: 'number',
    },
    [
      { input: [1, 2, 3], output: 6 },
      { input: { values: [2, 2] }, output: 4 },
      { input: { values: [3] }, output: 3 },
    ],
  );

  assert.match(mismatch ?? '', /does not match inputContract\.type=object/i);

  const valid = validateContractExamplesConsistency(
    {
      type: 'array',
      shapeDescription: 'Array<number>',
    },
    {
      type: 'number',
      shapeDescription: 'number',
    },
    [
      { input: [1, 2], output: 3 },
      { input: [2, 3], output: 5 },
      { input: [3, 4], output: 7 },
    ],
  );

  assert.equal(valid, null);
});
