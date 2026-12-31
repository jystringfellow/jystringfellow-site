import type { ChallengeSpec } from './challenge-spec.ts';

export type ValidationErrorCategory =
  | 'SIGNATURE_INVALID'
  | 'EXECUTION_TIMEOUT'
  | 'OUTPUT_MISMATCH'
  | 'RUNTIME_EXCEPTION';

export type ValidationResult = {
  success: boolean;
  errorCategory?: ValidationErrorCategory;
  errorMessage?: string;
  failedExampleIndex?: number;
};

type ValidationOptions = {
  maxExampleRuntimeMs?: number;
};

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }

  return Date.now();
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }

  if (typeof left !== typeof right) {
    return false;
  }

  if (left === null || right === null) {
    return left === right;
  }

  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) {
      return false;
    }

    for (let index = 0; index < left.length; index += 1) {
      if (!deepEqual(left[index], right[index])) {
        return false;
      }
    }

    return true;
  }

  if (
    typeof left === 'object' &&
    typeof right === 'object' &&
    !Array.isArray(left) &&
    !Array.isArray(right)
  ) {
    const leftObject = left as Record<string, unknown>;
    const rightObject = right as Record<string, unknown>;
    const leftKeys = Object.keys(leftObject).sort();
    const rightKeys = Object.keys(rightObject).sort();

    if (!deepEqual(leftKeys, rightKeys)) {
      return false;
    }

    for (const key of leftKeys) {
      if (!deepEqual(leftObject[key], rightObject[key])) {
        return false;
      }
    }

    return true;
  }

  return false;
}

function resolveSolveChallenge(referenceSolution: string) {
  const cleanedSolution = referenceSolution.replace(/\/\*[\s\S]*?\*\/|([^\\:]|^)\/\/.*$/gm, '$1');

  let parametersText: string | null = null;
  const standardMatch = cleanedSolution.match(/function\s+solveChallenge\s*\(([^)]*)\)/);
  const arrowMatch = cleanedSolution.match(/(?:const|let|var)\s+solveChallenge\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/);
  const implicitArrowMatch = cleanedSolution.match(/(?:const|let|var)\s+solveChallenge\s*=\s*(?:async\s*)?([A-Za-z_$][\w$]*)\s*=>/);
  const functionExpressionMatch = cleanedSolution.match(/(?:const|let|var)\s+solveChallenge\s*=\s*(?:async\s*)?function\s*\(([^)]*)\)/);

  if (standardMatch) {
    parametersText = standardMatch[1];
  } else if (arrowMatch) {
    parametersText = arrowMatch[1];
  } else if (implicitArrowMatch) {
    parametersText = implicitArrowMatch[1];
  } else if (functionExpressionMatch) {
    parametersText = functionExpressionMatch[1];
  }

  if (parametersText === null) {
    return {
      error: 'Reference solution must implement function solveChallenge(input).',
      category: 'SIGNATURE_INVALID' as const,
      fn: null,
    };
  }

  const parameterCount = parametersText
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean).length;

  if (parameterCount !== 1) {
    return {
      error: 'solveChallenge must accept exactly one parameter.',
      category: 'SIGNATURE_INVALID' as const,
      fn: null,
    };
  }

  try {
    const candidate = new Function(
      `${referenceSolution}\n;return typeof solveChallenge !== 'undefined' ? solveChallenge : undefined;`,
    )();

    if (typeof candidate !== 'function') {
      return {
        error: 'Could not resolve solveChallenge from reference solution.',
        category: 'SIGNATURE_INVALID' as const,
        fn: null,
      };
    }

    return {
      fn: candidate as (input: unknown) => unknown,
      category: null,
      error: '',
    };
  } catch (caught) {
    return {
      error:
        caught instanceof Error
          ? caught.message
          : 'Reference solution threw during function construction.',
      category: 'RUNTIME_EXCEPTION' as const,
      fn: null,
    };
  }
}

export function checkStaticContradictions(
  examples: { input: unknown; output: unknown }[],
): string | null {
  for (let i = 0; i < examples.length; i += 1) {
    for (let j = i + 1; j < examples.length; j += 1) {
      if (deepEqual(examples[i].input, examples[j].input)) {
        if (!deepEqual(examples[i].output, examples[j].output)) {
          return `Contradicting outputs for identical input ${JSON.stringify(
            examples[i].input,
          )}: got both ${JSON.stringify(examples[i].output)} and ${JSON.stringify(
            examples[j].output,
          )}`;
        }
      }
    }
  }
  return null;
}

function matchesInputContractType(
  value: unknown,
  inputType: ChallengeSpec['inputContract']['type'],
) {
  if (inputType === 'array') {
    return Array.isArray(value);
  }

  if (inputType === 'object') {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  if (inputType === 'string') {
    return typeof value === 'string';
  }

  if (inputType === 'number') {
    return typeof value === 'number' && Number.isFinite(value);
  }

  return true;
}

function matchesOutputContractType(
  value: unknown,
  outputType: ChallengeSpec['outputContract']['type'],
) {
  if (outputType === 'array') {
    return Array.isArray(value);
  }

  if (outputType === 'object') {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  if (outputType === 'string') {
    return typeof value === 'string';
  }

  if (outputType === 'number') {
    return typeof value === 'number' && Number.isFinite(value);
  }

  if (outputType === 'boolean') {
    return typeof value === 'boolean';
  }

  return true;
}

export function validateStageExamples(
  examples: ChallengeSpec['examples'],
  options: { minExamples?: number; maxExamples?: number } = {},
): string | null {
  const minExamples = options.minExamples ?? 3;
  const maxExamples = options.maxExamples ?? 4;

  if (examples.length < minExamples) {
    return `Need at least ${minExamples} examples before continuing.`;
  }

  if (examples.length > maxExamples) {
    return `Too many examples (${examples.length}). Keep at most ${maxExamples}.`;
  }

  for (let i = 0; i < examples.length; i += 1) {
    for (let j = i + 1; j < examples.length; j += 1) {
      if (deepEqual(examples[i].input, examples[j].input)) {
        return `Duplicate input detected at examples ${i + 1} and ${j + 1}. Keep inputs unique.`;
      }
    }
  }

  const contradiction = checkStaticContradictions(examples);
  if (contradiction) {
    return contradiction;
  }

  return null;
}

export function validateContractExamplesConsistency(
  inputContract: ChallengeSpec['inputContract'],
  outputContract: ChallengeSpec['outputContract'],
  examples: ChallengeSpec['examples'],
): string | null {
  for (let index = 0; index < examples.length; index += 1) {
    const example = examples[index];
    if (!matchesInputContractType(example.input, inputContract.type)) {
      return `Example ${index + 1} input does not match inputContract.type=${inputContract.type}.`;
    }
    if (!matchesOutputContractType(example.output, outputContract.type)) {
      return `Example ${index + 1} output does not match outputContract.type=${outputContract.type}.`;
    }
  }

  return null;
}

export function validateChallengeSpec(
  spec: ChallengeSpec,
  referenceSolution: string,
  options: ValidationOptions = {},
): ValidationResult {
  const contradiction = checkStaticContradictions(spec.examples);
  if (contradiction) {
    return {
      success: false,
      errorCategory: 'OUTPUT_MISMATCH',
      errorMessage: contradiction,
    };
  }

  const maxExampleRuntimeMs = options.maxExampleRuntimeMs ?? 100;
  const resolved = resolveSolveChallenge(referenceSolution);

  if (!resolved.fn) {
    return {
      success: false,
      errorCategory: resolved.category ?? 'RUNTIME_EXCEPTION',
      errorMessage: resolved.error,
    };
  }

  for (let index = 0; index < spec.examples.length; index += 1) {
    const example = spec.examples[index];

    try {
      const start = nowMs();
      const actualOutput = resolved.fn(example.input);
      const elapsedMs = nowMs() - start;

      if (elapsedMs > maxExampleRuntimeMs) {
        return {
          success: false,
          errorCategory: 'EXECUTION_TIMEOUT',
          errorMessage: `Example ${index + 1} exceeded ${maxExampleRuntimeMs}ms execution budget.`,
          failedExampleIndex: index,
        };
      }

      if (!deepEqual(actualOutput, example.output)) {
        return {
          success: false,
          errorCategory: 'OUTPUT_MISMATCH',
          errorMessage: `Example ${index + 1} mismatch. Expected ${JSON.stringify(example.output)}, got ${JSON.stringify(actualOutput)}.`,
          failedExampleIndex: index,
        };
      }
    } catch (caught) {
      return {
        success: false,
        errorCategory: 'RUNTIME_EXCEPTION',
        errorMessage:
          caught instanceof Error
            ? `Example ${index + 1} threw: ${caught.message}`
            : `Example ${index + 1} threw a runtime exception.`,
        failedExampleIndex: index,
      };
    }
  }

  return { success: true };
}
