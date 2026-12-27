import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitTopLevelCommaSeparated, looksLowSignalTestSet } from '../app/projects/algolens/domain/test-generation.ts';
import { validateChallengeSpec, checkStaticContradictions } from '../app/projects/algolens/domain/challenge-validator.ts';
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
    algorithmPattern: 'math',
    difficulty: 'beginner',
    inputContract: {
      type: 'array',
      shapeDescription: 'array of integers',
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
    algorithmPattern: 'math',
    difficulty: 'beginner',
    inputContract: {
      type: 'array',
      shapeDescription: 'array of integers',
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
    algorithmPattern: 'math',
    difficulty: 'beginner',
    inputContract: {
      type: 'array',
      shapeDescription: 'array of integers',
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
