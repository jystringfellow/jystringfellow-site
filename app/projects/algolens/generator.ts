import { AlgorithmPattern, Difficulty } from './algorithms';
import { defaultModelId } from './llm/model';

export { defaultModelId } from './llm/model';

const requiredFunctionName = 'solveChallenge';

const promptArtifactPatterns: RegExp[] = [
  /one short title/i,
  /one short paragraph/i,
  /exactly\s+4\s+lines/i,
  /json literal/i,
  /short bullets?/i,
  /connect story entities/i,
  /canonical algorithm/i,
  /input\s*:\s*<.+>/i,
  /output\s*:\s*<.+>/i,
  /valid javascript function/i,
  /do not include explanations/i,
  /generate one new hint/i,
  /student current code/i,
  /previously shown hints/i,
];

const allowedPrimitiveInputProperties = new Set([
  'length',
  'toString',
  'valueOf',
  'toLowerCase',
  'toUpperCase',
  'trim',
  'slice',
  'substring',
  'includes',
  'indexOf',
  'lastIndexOf',
  'startsWith',
  'endsWith',
  'replace',
  'split',
  'join',
  'charAt',
  'charCodeAt',
  'repeat',
  'map',
  'filter',
  'reduce',
  'some',
  'every',
  'find',
  'findIndex',
  'push',
  'pop',
  'shift',
  'unshift',
  'sort',
  'reverse',
  'flat',
  'flatMap',
  'toFixed',
  'toPrecision',
  'toExponential',
]);

export type GeneratedProblem = {
  title: string;
  problemStatement: string;
  examples: string[];
  canonicalMapping: string[];
  starterCode: string;
  solutionCode: string;
};

export type ProblemQualityCheck = {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
};

export type ProblemQualityDiagnostics = {
  passed: boolean;
  score: number;
  checks: ProblemQualityCheck[];
};

export type GenerationRequest = {
  topic: string;
  algorithm: AlgorithmPattern;
  difficulty: Difficulty;
  retryNote?: string;
};

type ParseGeneratedProblemContext = {
  topic: string;
  algorithm: AlgorithmPattern;
  difficulty: Difficulty;
};

export const modelOptions = [
  {
    id: defaultModelId,
    label: 'Qwen2.5 0.5B Instruct',
    note: 'Fastest default for browser-side generation.',
  },
  {
    id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    label: 'Llama 3.2 1B Instruct',
    note: 'Better quality, slower browser generation.',
  },
  {
    id: 'Llama-3.1-8B-Instruct-q4f16_1-MLC',
    label: 'Llama 3.1 8B Instruct',
    note: 'Higher quality, much heavier browser download.',
  },
];

export function supportsBrowserLLM() {
  return typeof window !== 'undefined' && 'gpu' in navigator;
}

export function buildGenerationMessages({
  topic,
  algorithm,
  difficulty,
  retryNote = '',
}: GenerationRequest) {
  const cleanTopic =
    topic.trim() || 'not specified (choose an engaging everyday theme)';

  return [
    {
      role: 'system' as const,
      content:
        'You are AlgoLens, an expert algorithms tutor. Generate concise original learning problems that map everyday interests to canonical CS algorithm patterns. Use the exact plain-text section headings requested. Keep the answer compact and deterministic. Do not output JSON.',
    },
    {
      role: 'user' as const,
      content: `Create one personalized algorithm practice problem.

Interest/topic: ${cleanTopic}
Algorithm pattern: ${algorithm.label}
Algorithm family: ${algorithm.family}
Canonical concept: ${algorithm.canonicalConcept}
Difficulty: ${difficulty}

Return plain text exactly in this format. Do not use JSON, braces, or markdown fences:
TITLE:
one short title

PROBLEM:
one short paragraph with concrete inputs, edge constraints, and clear success criteria; plain prose only (no code snippets)

EXAMPLES:
exactly 4 lines, each in this format and using valid JSON literals:
Input: <json literal> Output: <json literal>

MAPPING:
2 to 4 short bullets that connect story entities to canonical algorithm data structures/states

STARTER_CODE:
valid JavaScript function scaffold, no markdown fence

SOLUTION_CODE:
valid JavaScript function solution, no markdown fence

The STARTER_CODE must follow all rules:
- Must be a function declaration named ${requiredFunctionName}.
- Must include exactly one parameter named input.
- Must include a return statement.
- Must be runnable JavaScript in a browser console.
- Must NOT include top-level variables/constants outside the function.
- Must NOT include prose like "no starter code required".
- Must be intentionally incomplete and must not already solve the problem.

Use this exact shape (you may rename parameter, keep function name):
function ${requiredFunctionName}(input) {
  // TODO: implement
  return null;
}

The SOLUTION_CODE must follow all rules:
- Must be a function declaration named ${requiredFunctionName}.
- Must include exactly one parameter named input.
- Must solve the exact problem you generated.
- Must be runnable JavaScript in a browser console.
- Must include a return statement.

Constraints:
- Make the problem genuinely about the user's topic.
- Keep the algorithm choice technically correct for ${algorithm.label}.
- Avoid paid APIs, backend references, or pretending data was fetched.
- Keep starter code under 25 lines and runnable in a browser console.
- Keep solution code under 40 lines and runnable in a browser console.
- Use arrays/objects/grids/trees/lists as appropriate for the selected pattern.
- Every EXAMPLES line must represent exactly one input JSON literal for solveChallenge(input).
- Do not use tuple-style multi-argument inputs such as (a, b) in EXAMPLES.
- All 4 EXAMPLES inputs must be unique, and each identical input must always map to the same output.
- Enforce type consistency between EXAMPLES and SOLUTION_CODE. If EXAMPLES use primitive values, do not access made-up object properties (e.g. .duration).
- Avoid redundant pass-through loops or copy-only temporary arrays that do not change logic.
- STARTER_CODE must not return the input unchanged.
- SOLUTION_CODE must not be identical to STARTER_CODE.
${retryNote ? `
Additional correction requirement:
${retryNote}` : ''}`,
    },
  ];
}

function normalizeCodeForComparison(code: string) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*([{}();,=+\-*/<>])\s*/g, '$1');
}

function escapeRegexLiteral(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getFirstFunctionParameter(sourceCode: string) {
  const functionMatch = sourceCode.match(
    /^\s*function\s+[A-Za-z_$][\w$]*\s*\(([^)]*)\)/,
  );
  if (!functionMatch?.[1]) {
    return '';
  }

  const firstParam = functionMatch[1]
    .split(',')
    .map((param) => param.trim())
    .filter(Boolean)[0];

  return firstParam ?? '';
}

function getFunctionParameterCount(sourceCode: string) {
  const functionMatch = sourceCode.match(
    /^\s*function\s+[A-Za-z_$][\w$]*\s*\(([^)]*)\)/,
  );
  if (!functionMatch) {
    return -1;
  }

  const params = functionMatch[1]
    .split(',')
    .map((param) => param.trim())
    .filter(Boolean);

  return params.length;
}

function isIdentityLikeImplementation(sourceCode: string) {
  const firstParam = getFirstFunctionParameter(sourceCode);
  if (!firstParam) {
    return false;
  }

  const normalized = normalizeCodeForComparison(sourceCode);
  const escapedParam = escapeRegexLiteral(firstParam);
  const identityPattern = new RegExp(
    `return(?:\\()?(?:${escapedParam})(?:\\))?;`,
    'i',
  );

  return identityPattern.test(normalized);
}

function hasPromptArtifact(text: string) {
  const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return false;
  }

  return promptArtifactPatterns.some((pattern) => pattern.test(normalized));
}

function isPrimitiveValue(value: unknown) {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

function isPrimitiveArray(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.every((item) => isPrimitiveValue(item));
}

function parseExampleInputs(examples: string[]) {
  return examples
    .map((example) => parseExampleLine(example))
    .filter((example): example is ParsedExample => Boolean(example))
    .map((example) => example.input);
}

function inferInputDerivedVariables(sourceCode: string) {
  const inputParam = getFirstFunctionParameter(sourceCode);
  const inputDerived = new Set<string>();
  if (inputParam) {
    inputDerived.add(inputParam);
  }

  const assignmentPattern =
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_$][\w$]*)\s*(?:\[[^\]]+\])?/g;
  const forOfPattern =
    /for\s*\(\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s+of\s+([A-Za-z_$][\w$]*)\s*\)/g;

  let changed = true;
  while (changed) {
    changed = false;

    for (const match of sourceCode.matchAll(assignmentPattern)) {
      const lhs = match[1];
      const rhs = match[2];
      if (!lhs || !rhs) {
        continue;
      }

      if (inputDerived.has(rhs) && !inputDerived.has(lhs)) {
        inputDerived.add(lhs);
        changed = true;
      }
    }

    for (const match of sourceCode.matchAll(forOfPattern)) {
      const lhs = match[1];
      const rhs = match[2];
      if (!lhs || !rhs) {
        continue;
      }

      if (inputDerived.has(rhs) && !inputDerived.has(lhs)) {
        inputDerived.add(lhs);
        changed = true;
      }
    }
  }

  return inputDerived;
}

function hasPrimitiveTypeConsistencyRisk(solutionCode: string, examples: string[]) {
  const inputValues = parseExampleInputs(examples);
  if (inputValues.length === 0) {
    return false;
  }

  const primitiveArrayInputOnly = inputValues.every((value) => isPrimitiveArray(value));
  const primitiveScalarInputOnly = inputValues.every((value) => isPrimitiveValue(value));
  if (!primitiveArrayInputOnly && !primitiveScalarInputOnly) {
    return false;
  }

  const inputDerivedVariables = inferInputDerivedVariables(solutionCode);
  if (inputDerivedVariables.size === 0) {
    return false;
  }

  const propertyPattern =
    /([A-Za-z_$][\w$]*)\s*(?:\[[^\]]+\])?\s*(?:\.|\?\.)\s*([A-Za-z_$][\w$]*)/g;
  for (const match of solutionCode.matchAll(propertyPattern)) {
    const base = match[1];
    const property = match[2];
    if (!base || !property) {
      continue;
    }

    if (!inputDerivedVariables.has(base)) {
      continue;
    }

    if (!allowedPrimitiveInputProperties.has(property)) {
      return true;
    }
  }

  return false;
}

function hasRedundantCopyLoop(sourceCode: string) {
  const normalized = sourceCode.replace(/\s+/g, ' ').trim();

  const forOfCopyPattern =
    /for\s*\(\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s+of\s+([A-Za-z_$][\w$]*)\s*\)\s*\{\s*([A-Za-z_$][\w$]*)\.push\(\s*\1\s*\)\s*;?\s*\}/;
  if (forOfCopyPattern.test(normalized)) {
    return true;
  }

  const indexedCopyPattern =
    /for\s*\(\s*(?:let|var|const)\s+([A-Za-z_$][\w$]*)\s*=\s*0\s*;\s*\1\s*<\s*([A-Za-z_$][\w$]*)\.length\s*;\s*\1\+\+\s*\)\s*\{\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*\2\s*\[\s*\1\s*\]\s*;\s*([A-Za-z_$][\w$]*)\.push\(\s*\3\s*\)\s*;?\s*\}/;
  return indexedCopyPattern.test(normalized);
}

function isStarterTooCloseToSolution(starterCode: string, solutionCode: string) {
  if (!starterCode.trim() || !solutionCode.trim()) {
    return false;
  }

  const starterNormalized = normalizeCodeForComparison(starterCode);
  const solutionNormalized = normalizeCodeForComparison(solutionCode);
  if (!starterNormalized || !solutionNormalized) {
    return false;
  }

  if (starterNormalized === solutionNormalized) {
    return true;
  }

  if (solutionNormalized.includes(starterNormalized)) {
    const overlapRatio = starterNormalized.length / solutionNormalized.length;
    return overlapRatio >= 0.72;
  }

  return false;
}

function buildStarterFallback(problemTitle: string) {
  return `function solveChallenge(input) {
  // TODO: implement ${problemTitle.toLowerCase()}
  return null;
}`;
}

function buildFallbackProblemStatement(context?: ParseGeneratedProblemContext) {
  if (!context) {
    return 'Design and implement a function that solves the generated algorithm challenge on the provided input.';
  }

  const topic = context.topic.trim() || 'an everyday scenario';
  return `Given ${topic}-themed input data, implement solveChallenge(input) using ${context.algorithm.label} to compute the requested result for ${context.difficulty}-level practice.`;
}

function extractNarrativeParagraph(raw: string) {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) {
        return false;
      }

      if (
        /^(TITLE|PROBLEM|EXAMPLES|MAPPING|STARTER_CODE|SOLUTION_CODE)\s*:?$/i.test(
          line,
        )
      ) {
        return false;
      }

      if (/^function\s+[A-Za-z_$][\w$]*\s*\(/.test(line)) {
        return false;
      }

      if (/^(return|const|let|var)\b/.test(line)) {
        return false;
      }

      return true;
    })
    .slice(0, 4)
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function ensureStarterFunction(starterCode: string, problemTitle: string) {
  const hasFunctionDeclaration = /\bfunction\s+[A-Za-z_$][\w$]*\s*\(/.test(
    starterCode,
  );
  const hasReturnStatement = /\breturn\b/.test(starterCode);
  const startsWithFunction = /^\s*function\b/.test(starterCode);
  const hasSingleInputParameter = getFunctionParameterCount(starterCode) === 1;
  const isSyntaxValid = (() => {
    try {
      new Function(`${starterCode}\nreturn true;`);
      return true;
    } catch {
      return false;
    }
  })();

  if (
    hasFunctionDeclaration &&
    hasReturnStatement &&
    startsWithFunction &&
    hasSingleInputParameter &&
    isSyntaxValid &&
    !isIdentityLikeImplementation(starterCode)
  ) {
    return starterCode;
  }

  return buildStarterFallback(problemTitle);
}

function ensureSolutionFunction(solutionCode: string) {
  const hasFunctionDeclaration = /^\s*function\s+[A-Za-z_$][\w$]*\s*\(/.test(
    solutionCode,
  );
  const hasReturnStatement = /\breturn\b/.test(solutionCode);
  const hasSingleInputParameter = getFunctionParameterCount(solutionCode) === 1;
  const isSyntaxValid = (() => {
    try {
      new Function(`${solutionCode}\nreturn true;`);
      return true;
    } catch {
      return false;
    }
  })();

  if (
    hasFunctionDeclaration &&
    hasReturnStatement &&
    hasSingleInputParameter &&
    isSyntaxValid &&
    !isIdentityLikeImplementation(solutionCode)
  ) {
    return solutionCode;
  }

  return '';
}

function formatLiteral(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function inferFunctionName(sourceCode: string) {
  const functionMatch = sourceCode.match(/function\s+([A-Za-z_$][\w$]*)\s*\(/);
  if (functionMatch?.[1]) {
    return functionMatch[1];
  }

  return '';
}

function buildExamplesFromSolution(solutionCode: string, seedInputs: unknown[] = []) {
  const functionName = inferFunctionName(solutionCode);
  if (!functionName) {
    return [] as string[];
  }

  try {
    const fn = new Function(
      `${solutionCode}\n;return typeof ${functionName} !== 'undefined' ? ${functionName} : undefined;`,
    )();

    if (typeof fn !== 'function') {
      return [];
    }

    const candidateInputs: unknown[] = [];

    const pushCandidate = (value: unknown) => {
      const signature = formatLiteral(value);
      if (candidateInputs.some((item) => formatLiteral(item) === signature)) {
        return;
      }

      candidateInputs.push(value);
    };

    for (const seedInput of seedInputs) {
      if (Array.isArray(seedInput)) {
        pushCandidate(seedInput);
        pushCandidate([]);
        if (seedInput.length > 0) {
          pushCandidate([seedInput[0]]);
          pushCandidate(seedInput.slice(0, Math.max(1, Math.floor(seedInput.length / 2))));
          pushCandidate([...seedInput].reverse());
          pushCandidate([...seedInput, seedInput[0]]);
        }
        continue;
      }

      if (typeof seedInput === 'string') {
        pushCandidate(seedInput);
        pushCandidate(seedInput.slice(0, Math.max(1, Math.floor(seedInput.length / 2))));
        pushCandidate(seedInput + seedInput.charAt(0));
        pushCandidate('');
        continue;
      }

      if (typeof seedInput === 'number') {
        pushCandidate(seedInput);
        pushCandidate(seedInput + 1);
        pushCandidate(0);
        continue;
      }

      if (
        typeof seedInput === 'object' &&
        seedInput !== null &&
        !Array.isArray(seedInput)
      ) {
        const objectSeed = seedInput as Record<string, unknown>;
        pushCandidate(objectSeed);
        const variedObject = Object.fromEntries(
          Object.entries(objectSeed).map(([key, value]) => {
            if (typeof value === 'number') {
              return [key, value + 1];
            }

            if (Array.isArray(value)) {
              return [key, [...value].reverse()];
            }

            return [key, value];
          }),
        );
        pushCandidate(variedObject);
      }
    }

    if (candidateInputs.length === 0) {
      [
        [],
        [1],
        [1, 2, 3],
        [3, 1, 2, 1],
        ['a', 'b', 'a'],
        [5, 4, 3, 2, 1],
        [2, 2, 2, 2],
        '',
        'abba',
        0,
        1,
      ].forEach((value) => pushCandidate(value));
    }

    const examples: string[] = [];
    const seenInputs = new Set<string>();
    for (const input of candidateInputs) {
      if (examples.length >= 4) {
        break;
      }

      const signature = formatLiteral(input);
      if (seenInputs.has(signature)) {
        continue;
      }

      try {
        const expected = fn(input);
        if (expected === undefined) {
          continue;
        }
        seenInputs.add(signature);
        examples.push(
          `Input: ${formatLiteral(input)} Output: ${formatLiteral(expected)}`,
        );
      } catch {
        continue;
      }
    }

    return examples;
  } catch {
    return [];
  }
}

function parseLooseLiteral(text: string) {
  const trimmed = text.trim();
  if (!trimmed) {
    return undefined;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      return new Function(`return (${trimmed});`)();
    } catch {
      return undefined;
    }
  }
}

function splitTopLevelCommaSeparated(text: string) {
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

function parseExampleInputLiteral(text: string) {
  const trimmed = text.trim();
  if (!trimmed) {
    return undefined;
  }

  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    const inner = trimmed.slice(1, -1).trim();
    const parts = splitTopLevelCommaSeparated(inner);
    if (parts.length > 1) {
      const parsedParts = parts
        .map((part) => parseLooseLiteral(part))
        .filter((value) => value !== undefined);
      if (parsedParts.length !== parts.length) {
        return undefined;
      }

      return parsedParts;
    }

    return parseLooseLiteral(inner);
  }

  return parseLooseLiteral(trimmed);
}

type ParsedExample = {
  input: unknown;
  output?: unknown;
};

function parseExampleLine(example: string): ParsedExample | null {
  const normalized = cleanInlineMarkdown(example)
    .replace(/^example\s*\d+\s*[:.-]?\s*/i, '')
    .trim();

  if (hasPromptArtifact(normalized)) {
    return null;
  }

  const inputMatch = normalized.match(
    /input\s*:\s*(.+?)(?=\s*(?:expected\s+)?output\s*:|$)/i,
  );
  if (!inputMatch?.[1]) {
    return null;
  }

  const input = parseExampleInputLiteral(inputMatch[1].trim());
  if (input === undefined) {
    return null;
  }

  const outputMatch = normalized.match(/(?:expected\s+)?output\s*:\s*(.+)$/i);
  const output = outputMatch?.[1]
    ? parseLooseLiteral(outputMatch[1].trim())
    : undefined;

  return { input, output };
}

function formatExampleLine(input: unknown, output: unknown) {
  return `Input: ${formatLiteral(input)} Output: ${formatLiteral(output)}`;
}

function valuesEqual(left: unknown, right: unknown) {
  if (Object.is(left, right)) {
    return true;
  }

  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function getRunnableFunction(sourceCode: string) {
  const functionName = inferFunctionName(sourceCode);
  if (!functionName) {
    return null;
  }

  try {
    const fn = new Function(
      `${sourceCode}\n;return typeof ${functionName} !== 'undefined' ? ${functionName} : undefined;`,
    )();
    return typeof fn === 'function' ? (fn as (input: unknown) => unknown) : null;
  } catch {
    return null;
  }
}

function normalizeAndRepairExamples(examples: string[], solutionCode: string) {
  const solutionFn = getRunnableFunction(solutionCode);
  const normalized: string[] = [];
  const seenInputs = new Set<string>();
  const parsedExamples = examples
    .map((example) => parseExampleLine(example))
    .filter((example): example is ParsedExample => Boolean(example));

  for (const parsedExample of parsedExamples) {
    if (!solutionFn) {
      if (parsedExample.output !== undefined) {
        normalized.push(formatExampleLine(parsedExample.input, parsedExample.output));
      }
      continue;
    }

    try {
      const actualOutput = solutionFn(parsedExample.input);
      if (actualOutput === undefined) {
        continue;
      }

      const signature = formatLiteral(parsedExample.input);
      if (seenInputs.has(signature)) {
        continue;
      }

      seenInputs.add(signature);

      const output =
        parsedExample.output !== undefined &&
        valuesEqual(parsedExample.output, actualOutput)
          ? parsedExample.output
          : actualOutput;

      normalized.push(formatExampleLine(parsedExample.input, output));
    } catch {
      continue;
    }
  }

  if (normalized.length < 4) {
    const inferredExamples = buildExamplesFromSolution(
      solutionCode,
      parsedExamples.map((example) => example.input),
    );
    for (const inferred of inferredExamples) {
      if (normalized.length >= 4) {
        break;
      }

      const parsed = parseExampleLine(inferred);
      if (!parsed) {
        continue;
      }

      const signature = formatLiteral(parsed.input);
      if (seenInputs.has(signature)) {
        continue;
      }

      seenInputs.add(signature);
      normalized.push(inferred);
    }
  }

  return normalized.slice(0, 4);
}

function starterSolvesExamples(starterCode: string, examples: string[]) {
  const starterFn = getRunnableFunction(starterCode);
  if (!starterFn) {
    return false;
  }

  const parsedExamples = examples
    .map((example) => parseExampleLine(example))
    .filter(
      (example): example is ParsedExample =>
        Boolean(example && example.output !== undefined),
    );

  if (parsedExamples.length < 3) {
    return false;
  }

  return parsedExamples.every((example) => {
    try {
      const actual = starterFn(example.input);
      return valuesEqual(actual, example.output);
    } catch {
      return false;
    }
  });
}

function hasLowQualityExamples(examples: string[]) {
  if (examples.some((example) => hasPromptArtifact(example))) {
    return true;
  }

  const parsed = examples
    .map((example) => parseExampleLine(example))
    .filter(
      (example): example is ParsedExample =>
        Boolean(example && example.output !== undefined),
    );

  if (parsed.length < 4) {
    return true;
  }

  const uniqueInputs = new Set(parsed.map((example) => formatLiteral(example.input)));
  const uniqueOutputs = new Set(
    parsed.map((example) => formatLiteral(example.output)),
  );
  const identityEchoes = parsed.filter((example) =>
    valuesEqual(example.input, example.output),
  ).length;

  const firstElementComparable = parsed.filter((example) => {
    const input = example.input;
    return (
      (Array.isArray(input) && input.length > 0) ||
      (typeof input === 'string' && input.length > 0)
    );
  });
  const firstElementEchoes = firstElementComparable.filter((example) => {
    const input = example.input;
    if (Array.isArray(input)) {
      return valuesEqual(example.output, input[0]);
    }

    if (typeof input === 'string') {
      return valuesEqual(example.output, input.charAt(0));
    }

    return false;
  }).length;

  return (
    uniqueInputs.size !== parsed.length ||
    uniqueOutputs.size <= 1 ||
    identityEchoes === parsed.length ||
    (firstElementComparable.length >= 3 &&
      firstElementEchoes === firstElementComparable.length)
  );
}

function hasFirstElementEchoSolution(solutionCode: string, examples: string[]) {
  const solutionFn = getRunnableFunction(solutionCode);
  if (!solutionFn) {
    return false;
  }

  const parsedInputs = examples
    .map((example) => parseExampleLine(example))
    .filter((example): example is ParsedExample => Boolean(example))
    .map((example) => example.input);

  const probes: unknown[] = [
    ...parsedInputs,
    [9, 2, 5],
    [4, 1, 4, 7],
    ['x', 'y', 'z'],
    'algo',
  ];

  let comparableCount = 0;
  let echoCount = 0;

  for (const input of probes) {
    const expectedFirstElement = Array.isArray(input)
      ? input[0]
      : typeof input === 'string'
        ? input.charAt(0)
        : undefined;

    if (expectedFirstElement === undefined) {
      continue;
    }

    try {
      const output = solutionFn(input);
      comparableCount += 1;
      if (valuesEqual(output, expectedFirstElement)) {
        echoCount += 1;
      }
    } catch {
      continue;
    }
  }

  return comparableCount >= 3 && echoCount === comparableCount;
}

function sanitizeCanonicalMapping(items: string[]) {
  return items
    .map((item) => cleanInlineMarkdown(item))
    .filter((item) => item.length > 0)
    .filter((item) => !hasPromptArtifact(item))
    .slice(0, 5);
}

function buildFallbackMapping(context?: ParseGeneratedProblemContext) {
  if (!context) {
    return ['Map the topic entities to algorithm input/output state updates.'];
  }

  return [
    `Model the ${context.topic.trim() || 'topic'} entities as ${context.algorithm.family} data, then apply ${context.algorithm.label} transitions to produce the required output.`,
  ];
}

function cleanInlineMarkdown(text: string) {
  return text
    .replace(/\*\*/g, '')
    .replace(/^[-#\s]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizeTitleText(text: string) {
  const singleLine = cleanInlineMarkdown(text)
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean) ?? '';
  return singleLine.replace(/\s*[-:|]+\s*$/, '').trim();
}

function normalizeProblemBody(text: string) {
  const sectionHeadingPattern =
    /^\s*(?:#+\s*)?(?:\*\*)?(TITLE|PROBLEM|EXAMPLES|MAPPING|STARTER_CODE|SOLUTION_CODE)(?:\*\*)?\s*:?\s*$/i;

  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/\n\s*[-]{3,}\s*\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) {
        return false;
      }

      if (sectionHeadingPattern.test(line)) {
        return false;
      }

      if (/^(function\s+\w+\s*\(|(?:const|let|var)\s+\w+\s*=)/i.test(line)) {
        return false;
      }

      if (/^[{}()[\];,]+$/.test(line)) {
        return false;
      }

      return true;
    })
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\b(?:EXAMPLES|MAPPING|STARTER_CODE|SOLUTION_CODE)\s*:/gi, ' ')
    .trim();
}

export function parseGeneratedProblem(
  raw: string,
  context?: ParseGeneratedProblemContext,
): GeneratedProblem {
  const trimmed = raw.trim();
  const normalized = trimmed.replace(/\r/g, '');

  const sectionPattern =
    /(?:^|\n)\s*(?:#+\s*)?(?:\*\*)?(TITLE|PROBLEM|EXAMPLES|MAPPING|STARTER_CODE|SOLUTION_CODE)(?:\*\*)?\s*:?\s*/gi;
  const sectionMatches = [...normalized.matchAll(sectionPattern)];
  const sectionContent: Record<string, string> = {
    TITLE: '',
    PROBLEM: '',
    EXAMPLES: '',
    MAPPING: '',
    STARTER_CODE: '',
    SOLUTION_CODE: '',
  };

  for (let index = 0; index < sectionMatches.length; index += 1) {
    const match = sectionMatches[index];
    const sectionName = (match[1] ?? '').toUpperCase();
    const contentStart = (match.index ?? 0) + match[0].length;
    const nextStart =
      index + 1 < sectionMatches.length
        ? (sectionMatches[index + 1].index ?? normalized.length)
        : normalized.length;

    if (sectionName in sectionContent) {
      sectionContent[sectionName] = normalized
        .slice(contentStart, nextStart)
        .replace(/^[-\s]+|[-\s]+$/g, '')
        .trim();
    }
  }

  const jsonStart = trimmed.indexOf('{');
  const jsonEnd = trimmed.lastIndexOf('}');

  if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(
        trimmed.slice(jsonStart, jsonEnd + 1),
      ) as Partial<GeneratedProblem>;

      if (
        parsed.title &&
        parsed.problemStatement &&
        parsed.starterCode &&
        parsed.solutionCode
      ) {
        const parsedExamples = Array.isArray(parsed.examples)
          ? parsed.examples
              .map((example) => {
                if (typeof example === 'string') {
                  return example;
                }

                if (
                  typeof example === 'object' &&
                  example !== null &&
                  'input' in example &&
                  ('output' in example || 'expected' in example)
                ) {
                  const record = example as {
                    input: unknown;
                    output?: unknown;
                    expected?: unknown;
                  };
                  const output =
                    record.output !== undefined ? record.output : record.expected;
                  if (output === undefined) {
                    return '';
                  }

                  return formatExampleLine(record.input, output);
                }

                return String(example);
              })
              .filter(Boolean)
              .slice(0, 4)
          : [];
        const parsedMapping = Array.isArray(parsed.canonicalMapping)
          ? parsed.canonicalMapping.map(String).slice(0, 5)
          : [];
        const safeMapping = sanitizeCanonicalMapping(parsedMapping);
        const safeTitle =
          normalizeTitleText(parsed.title) || 'Generated algorithm challenge';
        const safeProblemStatement =
          normalizeProblemBody(parsed.problemStatement) ||
          extractNarrativeParagraph(trimmed) ||
          buildFallbackProblemStatement(context);
        const safeStarterCode = ensureStarterFunction(String(parsed.starterCode), safeTitle);
        const safeSolutionCode = ensureSolutionFunction(
          String(parsed.solutionCode || safeStarterCode),
        );
        const repairedExamples = normalizeAndRepairExamples(
          parsedExamples,
          safeSolutionCode,
        );
        const finalStarterCode =
          starterSolvesExamples(safeStarterCode, repairedExamples) ||
          isStarterTooCloseToSolution(safeStarterCode, safeSolutionCode)
          ? buildStarterFallback(safeTitle)
          : safeStarterCode;

        return {
          title: safeTitle,
          problemStatement: safeProblemStatement,
          examples: repairedExamples,
          canonicalMapping:
            safeMapping.length > 0
              ? safeMapping
              : buildFallbackMapping(context),
          starterCode: finalStarterCode,
          solutionCode: safeSolutionCode,
        };
      }
    } catch {
      // Small browser models often emit JSON-like prose even when asked for sections.
      // Fall through to the section parser instead of failing the generation.
    }
  }

  const readSection = (name: keyof typeof sectionContent) =>
    sectionContent[name].trim();

  const readList = (name: keyof typeof sectionContent) =>
    readSection(name)
      .split(/\n|(?=\s[-*]\s)/)
      .map((line) => line.replace(/^[-*]\s*/, '').trim())
      .map((line) => line.replace(/^\*\*|\*\*$/g, '').trim())
      .filter(Boolean);

  const extractStarterCode = () => {
    const section = readSection('STARTER_CODE');
    if (!section) {
      return '';
    }

    const fenceMatch = section.match(/```(?:js|javascript)?\s*([\s\S]*?)```/i);
    if (fenceMatch?.[1]) {
      return fenceMatch[1].trim();
    }

    return section.replace(/^```(?:js|javascript)?|```$/g, '').trim();
  };

  const title =
    normalizeTitleText(readSection('TITLE')) ||
    normalizeTitleText(trimmed.match(/title\s*:\s*(.+)$/im)?.[1]?.trim() ?? '') ||
    'Generated algorithm challenge';
  const fallbackProblemMatch = trimmed.match(
    /(?:^|\n)\s*(?:#+\s*)?(?:\*\*)?problem(?:\*\*)?\s*:?\s*([\s\S]*?)(?=\n\s*(?:#+\s*)?(?:\*\*)?(?:examples|mapping|starter_code|solution_code|title)\b|$)/i,
  );
  const problemStatement =
    normalizeProblemBody(readSection('PROBLEM')) ||
    normalizeProblemBody(fallbackProblemMatch?.[1]?.trim() ?? '') ||
    normalizeProblemBody(extractNarrativeParagraph(trimmed)) ||
    buildFallbackProblemStatement(context);
  const examples = readList('EXAMPLES');
  const canonicalMapping = sanitizeCanonicalMapping(readList('MAPPING'));
  const starterCode = extractStarterCode() || buildStarterFallback(title);
  const solutionCodeSection = readSection('SOLUTION_CODE');
  const solutionFenceMatch = solutionCodeSection.match(
    /```(?:js|javascript)?\s*([\s\S]*?)```/i,
  );
  const rawSolutionCode =
    solutionFenceMatch?.[1]?.trim() ||
    solutionCodeSection.replace(/^```(?:js|javascript)?|```$/g, '').trim();
  const safeStarterCode = ensureStarterFunction(starterCode, title);
  const safeSolutionCode = ensureSolutionFunction(rawSolutionCode || safeStarterCode);
  const mergedExamples = normalizeAndRepairExamples(
    examples,
    safeSolutionCode,
  )
    .map((example) => cleanInlineMarkdown(example))
    .filter(Boolean)
    .slice(0, 4);
  const finalStarterCode =
    starterSolvesExamples(safeStarterCode, mergedExamples) ||
    isStarterTooCloseToSolution(safeStarterCode, safeSolutionCode)
    ? buildStarterFallback(title)
    : safeStarterCode;

  return {
    title,
    problemStatement,
    examples: mergedExamples,
    canonicalMapping:
      canonicalMapping.length > 0
        ? canonicalMapping.slice(0, 5)
        : buildFallbackMapping(context),
    starterCode: finalStarterCode,
    solutionCode: safeSolutionCode,
  };
}

export function evaluateGeneratedProblemQuality(
  problem: GeneratedProblem,
): ProblemQualityDiagnostics {
  const title = problem.title.trim().toLowerCase();
  const statement = problem.problemStatement.trim().toLowerCase();
  const starterNormalized = normalizeCodeForComparison(problem.starterCode);
  const solutionNormalized = normalizeCodeForComparison(problem.solutionCode);

  const hasGenericTitle = !title || title === 'generated algorithm challenge';
  const hasWeakStatement =
    statement.length < 60 ||
    statement.includes('generated algorithm challenge') ||
    statement.includes('selected algorithm pattern');
  const hasTemplateLeakage =
    hasPromptArtifact(problem.title) ||
    hasPromptArtifact(problem.problemStatement) ||
    problem.canonicalMapping.some((item) => hasPromptArtifact(item));
  const sameStarterAndSolution =
    starterNormalized.length > 0 && starterNormalized === solutionNormalized;
  const starterTooClose = isStarterTooCloseToSolution(
    problem.starterCode,
    problem.solutionCode,
  );
  const hasIdentitySolution = isIdentityLikeImplementation(problem.solutionCode);
  const hasInvalidSolution = !getRunnableFunction(problem.solutionCode);
  const hasFirstElementEcho = hasFirstElementEchoSolution(
    problem.solutionCode,
    problem.examples,
  );
  const hasSolvedStarter = starterSolvesExamples(problem.starterCode, problem.examples);
  const hasWeakMapping =
    problem.canonicalMapping.length === 0 ||
    problem.canonicalMapping.every((item) => item.trim().length < 18);
  const hasLowExamples = hasLowQualityExamples(problem.examples);
  const hasTypeConsistencyRisk = hasPrimitiveTypeConsistencyRisk(
    problem.solutionCode,
    problem.examples,
  );
  const hasRedundantBoilerplate = hasRedundantCopyLoop(problem.solutionCode);

  const checks: ProblemQualityCheck[] = [
    {
      key: 'title-specific',
      label: 'Specific title',
      passed: !hasGenericTitle,
      detail: hasGenericTitle
        ? 'Title is missing or too generic.'
        : 'Title looks topic-specific.',
    },
    {
      key: 'problem-specific',
      label: 'Concrete problem statement',
      passed: !hasWeakStatement,
      detail: hasWeakStatement
        ? 'Problem statement is short or generic.'
        : 'Problem statement includes concrete details.',
    },
    {
      key: 'no-template-leakage',
      label: 'No prompt template leakage',
      passed: !hasTemplateLeakage,
      detail: hasTemplateLeakage
        ? 'Generated text appears to include instruction template content.'
        : 'No prompt/template artifacts detected.',
    },
    {
      key: 'starter-vs-solution',
      label: 'Starter is not the solution',
      passed: !sameStarterAndSolution && !starterTooClose && !hasSolvedStarter,
      detail:
        sameStarterAndSolution || starterTooClose || hasSolvedStarter
          ? 'Starter code is too close to solved output.'
          : 'Starter code remains appropriately incomplete.',
    },
    {
      key: 'solution-validity',
      label: 'Runnable non-identity solution',
      passed: !hasIdentitySolution && !hasInvalidSolution && !hasFirstElementEcho,
      detail:
        hasIdentitySolution || hasInvalidSolution || hasFirstElementEcho
          ? 'Solution is invalid or collapses to a trivial projection of input.'
          : 'Solution appears runnable and non-trivial.',
    },
    {
      key: 'solution-type-consistency',
      label: 'Solution type consistency',
      passed: !hasTypeConsistencyRisk,
      detail: hasTypeConsistencyRisk
        ? 'Solution accesses unsupported properties for the example input types.'
        : 'Solution operations are consistent with example input types.',
    },
    {
      key: 'solution-boilerplate',
      label: 'No redundant copy boilerplate',
      passed: !hasRedundantBoilerplate,
      detail: hasRedundantBoilerplate
        ? 'Solution appears to include copy-only loop boilerplate.'
        : 'No dead copy-loop boilerplate detected.',
    },
    {
      key: 'mapping-quality',
      label: 'Mapping quality',
      passed: !hasWeakMapping,
      detail: hasWeakMapping
        ? 'Mapping is missing or too weak.'
        : 'Mapping explains canonical reasoning.',
    },
    {
      key: 'example-quality',
      label: 'Examples quality',
      passed: !hasLowExamples,
      detail: hasLowExamples
        ? 'Examples are weak, repetitive, or invalid.'
        : 'Examples are valid and diverse enough.',
    },
  ];

  const passedCheckCount = checks.filter((check) => check.passed).length;
  const score = Number(((passedCheckCount / checks.length) * 10).toFixed(1));

  return {
    passed: checks.every((check) => check.passed),
    score,
    checks,
  };
}

export function isLowSignalGeneratedProblem(problem: GeneratedProblem) {
  return !evaluateGeneratedProblemQuality(problem).passed;
}
