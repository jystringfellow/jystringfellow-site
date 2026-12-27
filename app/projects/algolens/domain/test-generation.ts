import { inferFunctionName, sanitizeRunnableCode } from './code-utils.ts';
import type { ProblemTestCase } from './types.ts';

function formatValue(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function isIdentityEchoTestSet(testCases: ProblemTestCase[]) {
  const comparableCases = testCases.filter((testCase) => testCase.args.length > 0);
  if (comparableCases.length < 3) {
    return false;
  }

  const identityMatchCount = comparableCases.filter((testCase) => {
    const firstArg = testCase.args[0];
    return formatValue(firstArg) === formatValue(testCase.expected);
  }).length;

  return identityMatchCount === comparableCases.length;
}

function isFirstElementProjectionTestSet(testCases: ProblemTestCase[]) {
  const comparableCases = testCases.filter((testCase) => {
    const firstArg = testCase.args[0];
    return (
      (Array.isArray(firstArg) && firstArg.length > 0) ||
      (typeof firstArg === 'string' && firstArg.length > 0)
    );
  });

  if (comparableCases.length < 3) {
    return false;
  }

  const projectionMatchCount = comparableCases.filter((testCase) => {
    const firstArg = testCase.args[0];
    const projected = Array.isArray(firstArg)
      ? firstArg[0]
      : typeof firstArg === 'string'
        ? firstArg.charAt(0)
        : undefined;
    if (projected === undefined) {
      return false;
    }
    return formatValue(projected) === formatValue(testCase.expected);
  }).length;

  return projectionMatchCount === comparableCases.length;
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

export function splitTopLevelCommaSeparated(text: string) {
  const parts: string[] = [];
  let current = '';
  let depthParen = 0;
  let depthBracket = 0;
  let depthBrace = 0;
  let quote: '"' | '\'' | null = null;
  let escaped = false;

  for (const char of text) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }

    if (char === '\\') {
      current += char;
      escaped = true;
      continue;
    }

    if (quote) {
      current += char;
      if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === '\'') {
      current += char;
      quote = char;
      continue;
    }

    if (char === '(') {
      depthParen += 1;
      current += char;
      continue;
    }

    if (char === ')') {
      depthParen = Math.max(0, depthParen - 1);
      current += char;
      continue;
    }

    if (char === '[') {
      depthBracket += 1;
      current += char;
      continue;
    }

    if (char === ']') {
      depthBracket = Math.max(0, depthBracket - 1);
      current += char;
      continue;
    }

    if (char === '{') {
      depthBrace += 1;
      current += char;
      continue;
    }

    if (char === '}') {
      depthBrace = Math.max(0, depthBrace - 1);
      current += char;
      continue;
    }

    if (
      char === ',' &&
      depthParen === 0 &&
      depthBracket === 0 &&
      depthBrace === 0
    ) {
      const part = current.trim();
      if (part) {
        parts.push(part);
      }
      current = '';
      continue;
    }

    current += char;
  }

  const finalPart = current.trim();
  if (finalPart) {
    parts.push(finalPart);
  }

  return parts;
}

function parseExampleArgsFromInput(text: string) {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    const inner = trimmed.slice(1, -1).trim();
    const parts = splitTopLevelCommaSeparated(inner);
    if (parts.length > 1) {
      const parsed = parts.map((part) => parseLiteral(part));
      if (parsed.some((value) => value === undefined)) {
        return null;
      }

      return parsed;
    }

    const single = parseLiteral(inner);
    return single === undefined ? null : [single];
  }

  const parsed = parseLiteral(trimmed);
  return parsed === undefined ? null : [parsed];
}

function normalizeSingleInputArgs(argsValue: unknown) {
  const args = Array.isArray(argsValue) ? argsValue : [argsValue];
  if (args.length <= 1) {
    return args;
  }

  return [args];
}

function valueShapeSignature(value: unknown): string {
  if (value === null) {
    return 'null';
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return 'array<empty>';
    }

    const itemShapes = Array.from(
      new Set(value.slice(0, 4).map((item) => valueShapeSignature(item))),
    ).sort();
    return `array<${itemShapes.join('|')}>`;
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .slice(0, 6)
      .map(([key, nested]) => `${key}:${valueShapeSignature(nested)}`);
    return `object<{${entries.join(',')}}>`;
  }

  return typeof value;
}

function inferCanonicalInputShape(testCases: ProblemTestCase[]) {
  for (const testCase of testCases) {
    const normalizedArgs = normalizeSingleInputArgs(testCase.args);
    const firstArg = normalizedArgs[0];
    if (firstArg !== undefined) {
      return valueShapeSignature(firstArg);
    }
  }

  return '';
}

export function inferTestsFromExamples(examples: string[], maxCount = 4) {
  const tests: ProblemTestCase[] = [];

  for (const example of examples) {
    const inputMatch = example.match(
      /input\s*:\s*(.+?)(?=\s*(?:expected\s+)?output\s*:|$)/i,
    );
    const outputMatch = example.match(/(?:expected\s+)?output\s*:\s*(.+)$/i);

    if (!inputMatch || !outputMatch) {
      continue;
    }

    const parsedArgs = parseExampleArgsFromInput(inputMatch[1].trim());
    const parsedOutput = parseLiteral(outputMatch[1].trim());
    if (!parsedArgs || parsedOutput === undefined) {
      continue;
    }

    tests.push({
      description: `Example ${tests.length + 1}`,
      args: normalizeSingleInputArgs(parsedArgs),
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
        args: normalizeSingleInputArgs(item.args),
        expected: item.expected,
      }))
      .filter(
        (item) =>
          item.args[0] !== undefined &&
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
        args: normalizeSingleInputArgs(item?.args),
        expected: item?.expected,
      }))
      .filter(
        (item) =>
          item.args[0] !== undefined &&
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
      const args = normalizeSingleInputArgs(item?.args);
      if (args[0] === undefined || item?.expected === undefined) {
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
  seedTests: ProblemTestCase[] = [],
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

    const candidateArgs: unknown[][] = [];

    for (const seed of seedTests) {
      if (Array.isArray(seed.args) && seed.args.length > 0) {
        candidateArgs.push(normalizeSingleInputArgs(seed.args));
      }
    }

    const firstSeedInput = seedTests[0]?.args?.[0];
    if (Array.isArray(firstSeedInput)) {
      candidateArgs.push([[]]);
      if (firstSeedInput.length > 0) {
        candidateArgs.push([[firstSeedInput[0]]]);
      }
      candidateArgs.push([[...firstSeedInput].reverse()]);
    } else if (
      typeof firstSeedInput === 'object' &&
      firstSeedInput !== null &&
      !Array.isArray(firstSeedInput)
    ) {
      candidateArgs.push([{ ...(firstSeedInput as Record<string, unknown>) }]);
    } else if (typeof firstSeedInput === 'string') {
      candidateArgs.push(['']);
      candidateArgs.push([firstSeedInput]);
    } else if (typeof firstSeedInput === 'number') {
      candidateArgs.push([0]);
      candidateArgs.push([firstSeedInput]);
    }

    if (candidateArgs.length === 0) {
      candidateArgs.push([[]], [[1]], [[1, 2, 3]], [[3, 1, 2, 1]]);
    }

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
  const canonicalInputShape = inferCanonicalInputShape(baseTests);

  for (const testCase of [...baseTests, ...generatedTests]) {
    const normalizedArgs = normalizeSingleInputArgs(testCase.args);
    if (normalizedArgs[0] === undefined) {
      continue;
    }

    if (
      canonicalInputShape &&
      valueShapeSignature(normalizedArgs[0]) !== canonicalInputShape
    ) {
      continue;
    }

    const signature = `${formatValue(normalizedArgs)}|${formatValue(testCase.expected)}`;
    if (seen.has(signature)) {
      continue;
    }

    seen.add(signature);
    merged.push({
      description: testCase.description,
      args: normalizedArgs,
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

  if (isIdentityEchoTestSet(testCases)) {
    return true;
  }

  if (isFirstElementProjectionTestSet(testCases)) {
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
