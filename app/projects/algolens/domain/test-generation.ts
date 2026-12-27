import { inferFunctionName, sanitizeRunnableCode } from './code-utils';
import type { ProblemTestCase } from './types';

function formatValue(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function parseLiteral(text: string) {
  try {
    return new Function(`return (${text});`)();
  } catch {
    const trimmed = text.trim();
    const arrayLike = trimmed.match(/^\[(.*)\]$/);
    if (arrayLike) {
      const rawParts = arrayLike[1]
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);

      return rawParts.map((part) => {
        const numeric = Number(part);
        if (!Number.isNaN(numeric) && /^-?\d+(\.\d+)?$/.test(part)) {
          return numeric;
        }

        return part.replace(/^['"]|['"]$/g, '');
      });
    }

    return undefined;
  }
}

export function inferTestsFromExamples(examples: string[], maxCount = 4) {
  const tests: ProblemTestCase[] = [];

  for (const example of examples) {
    const inputMatch = example.match(/input\s*:\s*(.+?)(?=\s*output\s*:|$)/i);
    const outputMatch = example.match(/output\s*:\s*(.+)$/i);

    if (!inputMatch || !outputMatch) {
      continue;
    }

    const parsedInput = parseLiteral(inputMatch[1].trim());
    const parsedOutput = parseLiteral(outputMatch[1].trim());
    if (parsedInput === undefined || parsedOutput === undefined) {
      continue;
    }

    tests.push({
      description: `Example ${tests.length + 1}`,
      args: Array.isArray(parsedInput) ? [parsedInput] : [parsedInput],
      expected: parsedOutput,
    });
  }

  return tests.slice(0, maxCount);
}

function parseJsonArrayPayload(text: string) {
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }

  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as Array<{
      description?: unknown;
      args?: unknown;
      expected?: unknown;
    }>;
    return parsed
      .map((item, index) => ({
        description:
          typeof item.description === 'string'
            ? item.description
            : `Generated test ${index + 1}`,
        args: Array.isArray(item.args) ? item.args : [item.args],
        expected: item.expected,
      }))
      .filter(
        (item) =>
          item.args.every((arg: unknown) => arg !== undefined) &&
          item.expected !== undefined,
      );
  } catch {
    return null;
  }
}

function parseLooseArrayPayload(text: string) {
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }

  try {
    const evaluated = new Function(`return (${text.slice(start, end + 1)});`)();
    if (!Array.isArray(evaluated)) {
      return null;
    }

    return evaluated
      .map((item, index) => ({
        description:
          typeof item?.description === 'string'
            ? item.description
            : `Generated test ${index + 1}`,
        args: Array.isArray(item?.args) ? item.args : [item?.args],
        expected: item?.expected,
      }))
      .filter(
        (item) =>
          item.args.every((arg: unknown) => arg !== undefined) &&
          item.expected !== undefined,
      );
  } catch {
    return null;
  }
}

function parseObjectBlocksPayload(text: string) {
  const objects = text.match(/\{[\s\S]*?\}/g) ?? [];
  const parsed: ProblemTestCase[] = [];

  for (let index = 0; index < objects.length; index += 1) {
    const block = objects[index];
    try {
      const item = new Function(`return (${block});`)();
      const args = Array.isArray(item?.args) ? item.args : [item?.args];
      if (
        args.some((arg: unknown) => arg === undefined) ||
        item?.expected === undefined
      ) {
        continue;
      }

      parsed.push({
        description:
          typeof item?.description === 'string'
            ? item.description
            : `Generated test ${index + 1}`,
        args,
        expected: item?.expected,
      });
    } catch {
      continue;
    }
  }

  return parsed;
}

export function parseFlexibleTestsPayload(text: string) {
  const jsonArray = parseJsonArrayPayload(text);
  if (jsonArray && jsonArray.length > 0) {
    return jsonArray;
  }

  const looseArray = parseLooseArrayPayload(text);
  if (looseArray && looseArray.length > 0) {
    return looseArray;
  }

  return parseObjectBlocksPayload(text);
}

export function buildTestsFromReferenceSolution(
  referenceSolution: string,
  minimumTestCount: number,
) {
  const code = sanitizeRunnableCode(referenceSolution);
  const fnName = inferFunctionName(code);
  if (!fnName) {
    return [] as ProblemTestCase[];
  }

  try {
    const fn = new Function(
      `${code}\n;return typeof ${fnName} !== 'undefined' ? ${fnName} : undefined;`,
    )();
    if (typeof fn !== 'function') {
      return [];
    }

    const candidateArgs: unknown[][] = [
      [[]],
      [[1]],
      [[1, 2, 3]],
      [[3, 1, 2, 1]],
      [['a', 'b', 'a']],
      [[{ value: 1 }, { value: 2 }]],
      [0],
      [1],
      [[5, 4, 3, 2, 1]],
      [[2, 2, 2, 2]],
    ];

    const tests: ProblemTestCase[] = [];
    for (const args of candidateArgs) {
      if (tests.length >= minimumTestCount) {
        break;
      }

      try {
        const expected = fn(...args);
        if (expected === undefined) {
          continue;
        }
        tests.push({
          description: `Reference case ${tests.length + 1}`,
          args,
          expected,
        });
      } catch {
        continue;
      }
    }

    return tests;
  } catch {
    return [];
  }
}

export function mergeAndNormalizeTests(
  baseTests: ProblemTestCase[],
  generatedTests: ProblemTestCase[],
  minimumTestCount: number,
) {
  const merged: ProblemTestCase[] = [];
  const seen = new Set<string>();

  for (const testCase of [...baseTests, ...generatedTests]) {
    const signature = `${formatValue(testCase.args)}|${formatValue(testCase.expected)}`;
    if (seen.has(signature)) {
      continue;
    }

    seen.add(signature);
    merged.push({
      description: testCase.description,
      args: Array.isArray(testCase.args) ? testCase.args : [testCase.args],
      expected: testCase.expected,
    });
  }

  if (merged.length === 0) {
    return merged;
  }

  return merged.slice(0, minimumTestCount);
}

export function looksLowSignalTestSet(testCases: ProblemTestCase[]) {
  if (testCases.length === 0) {
    return true;
  }

  const expectedSignatures = new Set(
    testCases.map((testCase) => formatValue(testCase.expected)),
  );
  const allExpectedDefaultLike = testCases.every((testCase) => {
    const expected = testCase.expected;
    return (
      expected === '' ||
      expected === null ||
      expected === 0 ||
      expected === false ||
      (Array.isArray(expected) && expected.length === 0) ||
      (typeof expected === 'object' &&
        expected !== null &&
        Object.keys(expected).length === 0)
    );
  });

  return expectedSignatures.size <= 1 && allExpectedDefaultLike;
}
