import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parseExerciseDraft,
  parseExerciseGuidance,
  parseExerciseSolution,
} from '../app/projects/algolens/llm/generate-practice.ts';

const draft = {
  title: 'Paired Garden Beds',
  problem: 'Find whether two distinct bed lengths add up to the target.',
  input: 'An object containing sorted lengths and a target.',
  output: 'A boolean indicating whether a pair exists.',
  examples: [
    { input: { lengths: [2, 4, 5], target: 7 } },
    { input: { lengths: [2, 5, 8], target: 20 } },
    { input: { lengths: [], target: 0 } },
  ],
};

test('generated inputs retain the model-authored JSON values', () => {
  assert.deepEqual(
    parseExerciseDraft(JSON.stringify(draft)).exampleInputs,
    draft.examples.map(({ input }) => input)
  );
});

test('generated examples reject duplicate inputs even when object keys are reordered', () => {
  const examples = [
    ...draft.examples,
    { input: { target: 7, lengths: [2, 4, 5] } },
  ];
  assert.throws(
    () => parseExerciseDraft(JSON.stringify({ ...draft, examples })),
    /repeated an example input/
  );
});

test('generated solutions require a one-argument entry point', () => {
  assert.throws(
    () =>
      parseExerciseSolution(
        'function solveChallenge(input, target) { return false; }'
      ),
    /with one argument/
  );
});

test('generated JavaScript can be extracted from a code fence', () => {
  const code = 'function solveChallenge(input) { return input.length; }';
  assert.equal(
    parseExerciseSolution(
      'Here is the solution:\n```javascript\n' + code + '\n```'
    ),
    code
  );
});

test('review rejects a serialized pair when the exercise promises an array', () => {
  const review = JSON.stringify({
    usesPattern: true,
    problem: 'Find a pair of scores.',
    input: 'An object containing scores and a target.',
    output: 'An array of scores.',
    outputTypes: ['array'],
    firstHint: 'Start at the ends.',
    secondHint: 'Move one pointer based on the current sum.',
    walkthrough: 'Use the sorted order to rule out pairs.',
  });
  assert.throws(
    () =>
      parseExerciseGuidance(review, [
        {
          description: 'Found pair',
          args: [{ scores: [10, 20], target: 30 }],
          expected: '[10,20]',
        },
      ]),
    /declared return type disagreed/
  );
});
