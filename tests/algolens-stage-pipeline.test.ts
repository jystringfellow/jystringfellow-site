import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parseStageAProblemPayload,
  parseStageBContractPayload,
  parseStageCExamplesPayload,
} from '../app/projects/algolens/domain/stage-pipeline.ts';

test('parseStageAProblemPayload - parses strict heading format', () => {
  const raw = `TITLE: Playlist Window\nPROBLEM_STATEMENT: Find longest valid playlist chunk under duration.`;

  const parsed = parseStageAProblemPayload(raw);
  assert.ok(parsed);
  assert.equal(parsed.title, 'Playlist Window');
  assert.match(parsed.problemStatement, /longest valid playlist chunk/i);
});

test('parseStageBContractPayload - parses strict JSON object', () => {
  const raw = JSON.stringify({
    inputContract: {
      type: 'object',
      shapeDescription: '{ playlist: Array<number>, maxDuration: number }',
    },
    outputContract: {
      type: 'array',
      shapeDescription: 'Array<number>',
    },
    constraints: ['Non-negative durations', 'Return indices'],
  });

  const parsed = parseStageBContractPayload(raw);
  assert.ok(parsed);
  assert.equal(parsed.inputContract.type, 'object');
  assert.equal(parsed.outputContract.type, 'array');
  assert.match(parsed.inputContract.shapeDescription, /playlist/i);
  assert.equal(parsed.constraints.length, 2);
});

test('parseStageBContractPayload - rejects malformed payload', () => {
  const raw = JSON.stringify({
    inputContract: {
      type: 'object',
    },
    outputContract: {
      type: 'array',
      shapeDescription: 'Array<number>',
    },
  });

  const parsed = parseStageBContractPayload(raw);
  assert.equal(parsed, null);
});

test('parseStageCExamplesPayload - parses and caps examples', () => {
  const raw = JSON.stringify([
    { input: { arr: [1, 2], target: 3 }, output: [0, 1] },
    { input: { arr: [2, 3], target: 5 }, output: [0, 1] },
    { input: { arr: [4, 5], target: 9 }, output: [0, 1] },
    { input: { arr: [5, 6], target: 11 }, output: [0, 1] },
    { input: { arr: [7, 8], target: 15 }, output: [0, 1] },
  ]);

  const parsed = parseStageCExamplesPayload(raw);
  assert.ok(parsed);
  assert.equal(parsed.length, 4);
});

test('parseStageCExamplesPayload - rejects fewer than 3 examples', () => {
  const raw = JSON.stringify([
    { input: [1, 2], output: 3 },
    { input: [2, 3], output: 5 },
  ]);

  const parsed = parseStageCExamplesPayload(raw);
  assert.equal(parsed, null);
});
