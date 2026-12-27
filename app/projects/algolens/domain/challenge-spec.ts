import { algorithmPatterns, type AlgorithmId, type Difficulty } from '../algorithms';
import type { GeneratedProblem } from '../generator';

export type ChallengeSpecVersion = '2026.1';
export type InputContractType = 'array' | 'object' | 'string' | 'number' | 'json';

export type ChallengeExample = {
  input: unknown;
  output: unknown;
};

export type ChallengeSpec = {
  version: ChallengeSpecVersion;
  title: string;
  problemStatement: string;
  algorithmPattern: AlgorithmId;
  difficulty: Difficulty;
  inputContract: {
    type: InputContractType;
    shapeDescription: string;
  };
  examples: ChallengeExample[];
  constraints: string[];
  edgeCases: string[];
};

const validInputContractTypes: InputContractType[] = [
  'array',
  'object',
  'string',
  'number',
  'json',
];

function isAlgorithmId(value: string): value is AlgorithmId {
  return algorithmPatterns.some((pattern) => pattern.id === value);
}

function normalizeDifficulty(value: string): Difficulty | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'beginner' || normalized === 'easy') {
    return 'beginner';
  }
  if (normalized === 'intermediate' || normalized === 'medium') {
    return 'intermediate';
  }
  if (normalized === 'advanced' || normalized === 'hard') {
    return 'advanced';
  }

  return null;
}

function extractJsonObjectBlock(raw: string) {
  const fencedJsonMatch = raw.match(/```json\s*([\s\S]*?)```/i);
  if (fencedJsonMatch?.[1]) {
    return fencedJsonMatch[1].trim();
  }

  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return '';
  }

  return raw.slice(firstBrace, lastBrace + 1).trim();
}

function normalizeInputContractType(value: unknown): InputContractType {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (validInputContractTypes.includes(text as InputContractType)) {
    return text as InputContractType;
  }

  return 'json';
}

function formatLiteral(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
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

function parseExampleLine(exampleLine: string): ChallengeExample | null {
  const inputMatch = exampleLine.match(
    /input\s*:\s*(.+?)(?=\s*(?:expected\s+)?output\s*:|$)/i,
  );
  const outputMatch = exampleLine.match(/(?:expected\s+)?output\s*:\s*(.+)$/i);
  if (!inputMatch?.[1] || !outputMatch?.[1]) {
    return null;
  }

  const input = parseLooseLiteral(inputMatch[1]);
  const output = parseLooseLiteral(outputMatch[1]);
  if (input === undefined || output === undefined) {
    return null;
  }

  return {
    input,
    output,
  };
}

function describeValueShape(value: unknown, depth = 0): string {
  if (depth > 2) {
    return '...';
  }

  if (value === null) {
    return 'null';
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return 'Array<unknown>';
    }

    const itemShapes = Array.from(
      new Set(value.slice(0, 3).map((item) => describeValueShape(item, depth + 1))),
    ).sort();
    return `Array<${itemShapes.join(' | ')}>`;
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .slice(0, 5)
      .map(([key, nested]) => `${key}: ${describeValueShape(nested, depth + 1)}`);
    return `{ ${entries.join(', ')} }`;
  }

  return typeof value;
}

function inferInputContractType(examples: ChallengeExample[]): InputContractType {
  const inputs = examples.map((example) => example.input);
  if (inputs.length === 0) {
    return 'json';
  }

  const allArrays = inputs.every((value) => Array.isArray(value));
  if (allArrays) {
    return 'array';
  }

  const allObjects = inputs.every(
    (value) => typeof value === 'object' && value !== null && !Array.isArray(value),
  );
  if (allObjects) {
    return 'object';
  }

  const allStrings = inputs.every((value) => typeof value === 'string');
  if (allStrings) {
    return 'string';
  }

  const allNumbers = inputs.every((value) => typeof value === 'number');
  if (allNumbers) {
    return 'number';
  }

  return 'json';
}

function extractEdgeCaseHints(problemStatement: string) {
  const hints: string[] = [];
  const normalized = problemStatement.toLowerCase();

  if (/empty|no items|blank/.test(normalized)) {
    hints.push('Handle empty input safely.');
  }
  if (/duplicate|repeat/.test(normalized)) {
    hints.push('Handle duplicate values correctly.');
  }
  if (/negative/.test(normalized)) {
    hints.push('Account for negative values if present.');
  }

  return hints;
}

export function buildChallengeSpec(
  problem: GeneratedProblem,
  algorithmPattern: AlgorithmId,
  difficulty: Difficulty,
): ChallengeSpec | null {
  const parsedExamples = problem.examples
    .map((example) => parseExampleLine(example))
    .filter((example): example is ChallengeExample => Boolean(example));

  if (parsedExamples.length === 0) {
    return null;
  }

  const seenInputToOutput = new Map<string, string>();
  for (const example of parsedExamples) {
    const inputKey = formatLiteral(example.input);
    const outputKey = formatLiteral(example.output);
    const previousOutput = seenInputToOutput.get(inputKey);
    if (previousOutput && previousOutput !== outputKey) {
      return null;
    }
    seenInputToOutput.set(inputKey, outputKey);
  }

  const firstInput = parsedExamples[0]?.input;
  const inferredContractType = inferInputContractType(parsedExamples);

  return {
    version: '2026.1',
    title: problem.title,
    problemStatement: problem.problemStatement,
    algorithmPattern,
    difficulty,
    inputContract: {
      type: inferredContractType,
      shapeDescription: `Single input argument shape: ${describeValueShape(firstInput)}`,
    },
    examples: parsedExamples,
    constraints: [
      'Implement solveChallenge(input) with exactly one parameter.',
      'Output must match the provided examples exactly.',
    ],
    edgeCases: extractEdgeCaseHints(problem.problemStatement),
  };
}

export function parseWorkshopSpec(
  raw: string,
  fallbackAlgorithmPattern: AlgorithmId,
  fallbackDifficulty: Difficulty,
): ChallengeSpec | null {
  const jsonBlock = extractJsonObjectBlock(raw);
  if (!jsonBlock) {
    return null;
  }

  try {
    const parsed = JSON.parse(jsonBlock) as {
      title?: unknown;
      problemStatement?: unknown;
      algorithmPattern?: unknown;
      difficulty?: unknown;
      inputContract?: {
        type?: unknown;
        shapeDescription?: unknown;
      };
      examples?: Array<{ input?: unknown; output?: unknown }>;
      constraints?: unknown;
      edgeCases?: unknown;
    };

    const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
    const problemStatement =
      typeof parsed.problemStatement === 'string'
        ? parsed.problemStatement.trim()
        : '';
    if (!title || !problemStatement) {
      return null;
    }

    const algorithmPatternText =
      typeof parsed.algorithmPattern === 'string'
        ? parsed.algorithmPattern.trim().toLowerCase()
        : '';
    const algorithmPattern = isAlgorithmId(algorithmPatternText)
      ? algorithmPatternText
      : fallbackAlgorithmPattern;

    const parsedDifficulty =
      typeof parsed.difficulty === 'string'
        ? normalizeDifficulty(parsed.difficulty)
        : null;
    const difficulty = parsedDifficulty ?? fallbackDifficulty;

    const rawExamples = Array.isArray(parsed.examples) ? parsed.examples : [];
    const examples: ChallengeExample[] = rawExamples
      .filter((example) => example && 'input' in example && 'output' in example)
      .map((example) => ({
        input: example.input,
        output: example.output,
      }));

    if (examples.length === 0) {
      return null;
    }

    const inputContractType = normalizeInputContractType(parsed.inputContract?.type);
    const shapeDescription =
      typeof parsed.inputContract?.shapeDescription === 'string' &&
      parsed.inputContract.shapeDescription.trim().length > 0
        ? parsed.inputContract.shapeDescription.trim()
        : `Single input argument shape: ${describeValueShape(examples[0]?.input)}`;

    const constraints = Array.isArray(parsed.constraints)
      ? parsed.constraints.map((item) => String(item)).filter(Boolean)
      : [];
    const edgeCases = Array.isArray(parsed.edgeCases)
      ? parsed.edgeCases.map((item) => String(item)).filter(Boolean)
      : [];

    return {
      version: '2026.1',
      title,
      problemStatement,
      algorithmPattern,
      difficulty,
      inputContract: {
        type: inputContractType,
        shapeDescription,
      },
      examples,
      constraints,
      edgeCases,
    };
  } catch {
    return null;
  }
}
