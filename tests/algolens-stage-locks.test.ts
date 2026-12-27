import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildStageLocks,
  stageLocksForContractEdit,
  stageLocksForExamplesEdit,
  stageLocksForProblemEdit,
  withContractLocked,
  withExamplesLocked,
  withImplementationLocked,
  withProblemLocked,
} from '../app/projects/algolens/domain/stage-locks.ts';

test('buildStageLocks - starts unlocked', () => {
  assert.deepEqual(buildStageLocks(), {
    problemLocked: false,
    contractLocked: false,
    examplesLocked: false,
    implementationLocked: false,
  });
});

test('with*Locked helpers - lock sequentially', () => {
  const stageA = withProblemLocked(buildStageLocks());
  assert.equal(stageA.problemLocked, true);
  assert.equal(stageA.contractLocked, false);

  const stageB = withContractLocked(stageA);
  assert.equal(stageB.problemLocked, true);
  assert.equal(stageB.contractLocked, true);
  assert.equal(stageB.examplesLocked, false);

  const stageC = withExamplesLocked(stageB);
  assert.equal(stageC.problemLocked, true);
  assert.equal(stageC.contractLocked, true);
  assert.equal(stageC.examplesLocked, true);

  const stageD = withImplementationLocked(stageC);
  assert.deepEqual(stageD, {
    problemLocked: true,
    contractLocked: true,
    examplesLocked: true,
    implementationLocked: true,
  });
});

test('edit-back lock helpers - reset downstream checkpoints only', () => {
  assert.deepEqual(stageLocksForProblemEdit(), {
    problemLocked: false,
    contractLocked: false,
    examplesLocked: false,
    implementationLocked: false,
  });

  assert.deepEqual(stageLocksForContractEdit(), {
    problemLocked: true,
    contractLocked: false,
    examplesLocked: false,
    implementationLocked: false,
  });

  assert.deepEqual(stageLocksForExamplesEdit(), {
    problemLocked: true,
    contractLocked: true,
    examplesLocked: false,
    implementationLocked: false,
  });
});
