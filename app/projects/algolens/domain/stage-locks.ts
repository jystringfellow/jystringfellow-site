export type StageLocks = {
  problemLocked: boolean;
  contractLocked: boolean;
  examplesLocked: boolean;
  implementationLocked: boolean;
};

export function buildStageLocks(): StageLocks {
  return {
    problemLocked: false,
    contractLocked: false,
    examplesLocked: false,
    implementationLocked: false,
  };
}

export function withProblemLocked(previous: StageLocks): StageLocks {
  return {
    ...previous,
    problemLocked: true,
  };
}

export function withContractLocked(previous: StageLocks): StageLocks {
  return {
    ...previous,
    contractLocked: true,
  };
}

export function withExamplesLocked(previous: StageLocks): StageLocks {
  return {
    ...previous,
    examplesLocked: true,
  };
}

export function withImplementationLocked(previous: StageLocks): StageLocks {
  return {
    ...previous,
    implementationLocked: true,
  };
}

export function stageLocksForProblemEdit(): StageLocks {
  return buildStageLocks();
}

export function stageLocksForContractEdit(): StageLocks {
  return {
    problemLocked: true,
    contractLocked: false,
    examplesLocked: false,
    implementationLocked: false,
  };
}

export function stageLocksForExamplesEdit(): StageLocks {
  return {
    problemLocked: true,
    contractLocked: true,
    examplesLocked: false,
    implementationLocked: false,
  };
}
