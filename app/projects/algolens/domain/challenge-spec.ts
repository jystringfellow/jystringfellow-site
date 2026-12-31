import { algorithmPatterns, type AlgorithmId, type Difficulty } from '../algorithms.ts';
import type { GeneratedProblem } from '../generator';

export type ChallengeSpecVersion = '2026.1';
export type InputContractType = 'array' | 'object' | 'string' | 'number' | 'json';
export type OutputContractType =
  | 'array'
  | 'object'
  | 'string'
  | 'number'
  | 'boolean'
  | 'json';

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
  outputContract: {
    type: OutputContractType;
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

const validOutputContractTypes: OutputContractType[] = [
  'array',
  'object',
  'string',
  'number',
  'boolean',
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

  const fencedMatch = raw.match(/```(?:json|js|javascript)?\s*(\{[\s\S]*?\})\s*```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }

  let firstBrace = raw.indexOf('{');
  while (firstBrace !== -1) {
    const lastBrace = raw.lastIndexOf('}');
    if (lastBrace !== -1 && lastBrace > firstBrace) {
      const candidate = raw.slice(firstBrace, lastBrace + 1).trim();
      if (
        candidate.includes('"title"') ||
        candidate.includes('"problemStatement"') ||
        candidate.includes('"examples"') ||
        candidate.includes('"problem_statement"') ||
        candidate.includes('title:') ||
        candidate.includes('examples:')
      ) {
        return candidate;
      }
    }
    firstBrace = raw.indexOf('{', firstBrace + 1);
  }

  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first !== -1 && last !== -1 && last > first) {
    return raw.slice(first, last + 1).trim();
  }

  return '';
}

function normalizeInputContractType(value: unknown): InputContractType {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (validInputContractTypes.includes(text as InputContractType)) {
    return text as InputContractType;
  }

  return 'json';
}

function normalizeOutputContractType(value: unknown): OutputContractType {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (validOutputContractTypes.includes(text as OutputContractType)) {
    return text as OutputContractType;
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

function inferOutputContractType(examples: ChallengeExample[]): OutputContractType {
  const outputs = examples.map((example) => example.output);
  if (outputs.length === 0) {
    return 'json';
  }

  const allArrays = outputs.every((value) => Array.isArray(value));
  if (allArrays) {
    return 'array';
  }

  const allObjects = outputs.every(
    (value) => typeof value === 'object' && value !== null && !Array.isArray(value),
  );
  if (allObjects) {
    return 'object';
  }

  const allStrings = outputs.every((value) => typeof value === 'string');
  if (allStrings) {
    return 'string';
  }

  const allNumbers = outputs.every((value) => typeof value === 'number');
  if (allNumbers) {
    return 'number';
  }

  const allBooleans = outputs.every((value) => typeof value === 'boolean');
  if (allBooleans) {
    return 'boolean';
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
  const firstOutput = parsedExamples[0]?.output;
  const inferredContractType = inferInputContractType(parsedExamples);
  const inferredOutputType = inferOutputContractType(parsedExamples);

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
    outputContract: {
      type: inferredOutputType,
      shapeDescription: `Expected output shape: ${describeValueShape(firstOutput)}`,
    },
    examples: parsedExamples,
    constraints: [
      'Implement solveChallenge(input) with exactly one parameter.',
      'Output must match the provided examples exactly.',
    ],
    edgeCases: extractEdgeCaseHints(problem.problemStatement),
  };
}

function getAlternativeProperty<T = unknown>(
  obj: any,
  keys: string[],
): T | undefined {
  if (!obj || typeof obj !== 'object') {
    return undefined;
  }
  for (const key of keys) {
    if (key in obj) {
      return obj[key];
    }
  }
  return undefined;
}

function parseWorkshopSpecFromMarkdownFallback(
  raw: string,
  fallbackAlgorithmPattern: AlgorithmId,
  fallbackDifficulty: Difficulty,
): ChallengeSpec | null {
  const lines = raw.split('\n');

  // Extract Title
  const titleHeaderMatch = raw.match(/^(?:#\s+|\*\*Title:\*\*\s*|#\s+\*\*Title:\*\*\s*)(.+)$/im);
  const titleBulletMatch = raw.match(/\*\*Title:\*\*\s*([^\n]+)/i) || raw.match(/\*\*Challenge Title:\*\*\s*([^\n]+)/i);
  let title = (titleHeaderMatch?.[1] || titleBulletMatch?.[1] || '').replace(/\*\*|`/g, '').trim();
  if (!title) {
    // Look at first line
    const firstLine = lines.find(l => l.trim().startsWith('#') || l.trim().startsWith('**'));
    title = (firstLine || 'Creative Coding Challenge').replace(/[#*`:]/g, '').trim();
  }

  // Extract Algorithm Pattern
  let algorithmPattern = fallbackAlgorithmPattern;
  const algoMatch = raw.match(/\*\*Algorithm Pattern:\*\*\s*([^\n]+)/i) || raw.match(/\*\*Algorithm:\*\*\s*([^\n]+)/i);
  if (algoMatch?.[1]) {
    const parsedAlgo = algoMatch[1].replace(/[*`]/g, '').trim().toLowerCase().replace(/[\s_-]+/g, '-');
    if (isAlgorithmId(parsedAlgo)) {
      algorithmPattern = parsedAlgo;
    }
  }

  // Extract Difficulty
  let difficulty = fallbackDifficulty;
  const diffMatch = raw.match(/\*\*Difficulty:\*\*\s*([^\n]+)/i);
  if (diffMatch?.[1]) {
    const rawDiff = diffMatch[1].replace(/[*`]/g, '').trim();
    const parsedDifficulty = normalizeDifficulty(rawDiff);
    if (parsedDifficulty) {
      difficulty = parsedDifficulty;
    }
  }

  // Extract Examples
  const examples: ChallengeExample[] = [];
  for (const line of lines) {
    const cleanLine = line
      .replace(/^\s*[*+-]\s+|\d+\.\s+/, '')
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .trim();

    // Check if line contains an output marker
    const outputMarkerRegex = /(?:,\s*)?(?:Output|expected|result|expectedOutput|expected_output)\s*:\s*/i;
    const parts = cleanLine.split(outputMarkerRegex);
    if (parts.length === 2) {
      const inputRaw = parts[0].replace(/^(?:Input|Valid Input|input)\s*:\s*/i, '').trim();
      const outputRaw = parts[1].trim();
      const input = parseLooseLiteral(inputRaw);
      const output = parseLooseLiteral(outputRaw);
      if (input !== undefined && output !== undefined) {
        examples.push({ input, output });
      }
    } else {
      // Try arrow style: [1, 2, 3] -> 3
      const arrowMatch = cleanLine.match(/^([\s\S]+?)\s*->\s*([\s\S]+?)$/);
      if (arrowMatch?.[1] && arrowMatch?.[2]) {
        const input = parseLooseLiteral(arrowMatch[1]);
        const output = parseLooseLiteral(arrowMatch[2]);
        if (input !== undefined && output !== undefined) {
          examples.push({ input, output });
        }
      }
    }
  }

  // Extract Constraints and Edge Cases
  const constraints: string[] = [];
  const edgeCases: string[] = [];
  let currentSection: 'constraints' | 'edgecases' | 'none' = 'none';

  for (const line of lines) {
    const trimmed = line.trim();
    if (/constraints/i.test(trimmed)) {
      currentSection = 'constraints';
      continue;
    } else if (/edge\s*cases/i.test(trimmed)) {
      currentSection = 'edgecases';
      continue;
    } else if (trimmed.startsWith('#') || (trimmed.startsWith('**') && trimmed.endsWith('**'))) {
      currentSection = 'none';
    }

    if (currentSection === 'constraints' && trimmed.startsWith('*')) {
      constraints.push(trimmed.replace(/^\s*[*+-]\s+/, '').trim());
    } else if (currentSection === 'edgecases' && trimmed.startsWith('*')) {
      edgeCases.push(trimmed.replace(/^\s*[*+-]\s+/, '').trim());
    }
  }

  // Extract Problem Description
  let problemStatement = '';
  const problemMatch = raw.match(/\*\*Problem Statement:\*\*\s*(.+?)(?=\n\s*(?:\*\*|#|$))/i) ||
                       raw.match(/\*\*Description:\*\*\s*(.+?)(?=\n\s*(?:\*\*|#|$))/i) ||
                       raw.match(/\*\*Problem:\*\*\s*(.+?)(?=\n\s*(?:\*\*|#|$))/i) ||
                       raw.match(/\*\*Problem Statement:\*\*\s*([\s\S]+?)(?=\n\s*(?:\*\*|#|$))/i) ||
                       raw.match(/\*\*Description:\*\*\s*([\s\S]+?)(?=\n\s*(?:\*\*|#|$))/i) ||
                       raw.match(/\*\*Problem:\*\*\s*([\s\S]+?)(?=\n\s*(?:\*\*|#|$))/i);
  if (problemMatch?.[1]) {
    problemStatement = problemMatch[1].trim();
  } else {
    // Fallback: collect paragraphs that are not headers, metadata, or bullet lists
    const paragraphs: string[] = [];
    let collecting = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('#') || trimmed.startsWith('**Theme') || trimmed.startsWith('**Algorithm') || trimmed.startsWith('**Difficulty') || trimmed.startsWith('**Input Contract') || trimmed.startsWith('**Examples') || trimmed.startsWith('**Constraints') || trimmed.startsWith('**Edge Cases')) {
        collecting = false;
        continue;
      }
      if (trimmed.startsWith('*') || trimmed.startsWith('-') || /^[0-9]+\./.test(trimmed)) {
        continue;
      }
      paragraphs.push(trimmed);
    }
    problemStatement = paragraphs.slice(0, 3).join('\n\n') || `A creative ${algorithmPattern} coding challenge with theme metadata.`;
  }

  if (examples.length === 0) {
    return null;
  }

  return {
    version: '2026.1',
    title,
    problemStatement,
    algorithmPattern,
    difficulty,
    inputContract: {
      type: inferInputContractType(examples),
      shapeDescription: `Single input argument shape: ${describeValueShape(examples[0].input)}`,
    },
    outputContract: {
      type: inferOutputContractType(examples),
      shapeDescription: `Expected output shape: ${describeValueShape(examples[0].output)}`,
    },
    examples,
    constraints,
    edgeCases,
  };
}

export function parseWorkshopSpec(
  raw: string,
  fallbackAlgorithmPattern: AlgorithmId,
  fallbackDifficulty: Difficulty,
): ChallengeSpec | null {
  let spec: ChallengeSpec | null = null;
  const jsonBlock = extractJsonObjectBlock(raw);

  if (jsonBlock) {
    try {
      let parsed: any;
      try {
        parsed = JSON.parse(jsonBlock);
      } catch {
        try {
          parsed = new Function(`return (${jsonBlock});`)();
        } catch {
          parsed = null;
        }
      }

      if (parsed && typeof parsed === 'object') {
        const titleVal = getAlternativeProperty(parsed, ['title', 'challenge_title']);
        const title = typeof titleVal === 'string' ? titleVal.trim() : '';

        const problemStatementVal = getAlternativeProperty(parsed, [
          'problemStatement',
          'problem_statement',
          'statement',
          'description',
          'problem',
        ]);
        const problemStatement =
          typeof problemStatementVal === 'string' ? problemStatementVal.trim() : '';

        if (title && problemStatement) {
          const algorithmPatternVal = getAlternativeProperty(parsed, [
            'algorithmPattern',
            'algorithm_pattern',
            'pattern',
            'algorithm',
            'algo',
          ]);
          const algorithmPatternText =
            typeof algorithmPatternVal === 'string'
              ? algorithmPatternVal.trim().toLowerCase()
              : '';
          const algorithmPattern = isAlgorithmId(algorithmPatternText)
            ? algorithmPatternText
            : fallbackAlgorithmPattern;

          const difficultyVal = getAlternativeProperty(parsed, ['difficulty', 'diff']);
          const parsedDifficulty =
            typeof difficultyVal === 'string'
              ? normalizeDifficulty(difficultyVal)
              : null;
          const difficulty = parsedDifficulty ?? fallbackDifficulty;

          const examplesField = getAlternativeProperty(parsed, [
            'examples',
            'example_cases',
            'cases',
            'test_cases',
            'testCases',
          ]);
          const rawExamples = Array.isArray(examplesField) ? examplesField : [];
          const examples: ChallengeExample[] = rawExamples
            .filter((example) => example && typeof example === 'object')
            .map((example: any) => {
              const input = getAlternativeProperty(example, ['input', 'args', 'arguments']);
              const output = getAlternativeProperty(example, ['output', 'expected', 'expectedOutput', 'result', 'expected_output']);
              return { input, output };
            })
            .filter((example) => example.input !== undefined && example.output !== undefined);

          if (examples.length > 0) {
            const inputContractField = getAlternativeProperty(parsed, [
              'inputContract',
              'input_contract',
              'input',
              'contract',
            ]);
            const contractTypeVal = inputContractField
              ? getAlternativeProperty(inputContractField, ['type', 'inputType', 'input_type'])
              : undefined;
            const inputContractType = normalizeInputContractType(contractTypeVal);

            const shapeDescriptionVal = inputContractField
              ? getAlternativeProperty(inputContractField, [
                  'shapeDescription',
                  'shape_description',
                  'shape',
                  'description',
                  'desc',
                ])
              : undefined;
            const shapeDescription =
              typeof shapeDescriptionVal === 'string' &&
              shapeDescriptionVal.trim().length > 0
                ? shapeDescriptionVal.trim()
                : `Single input argument shape: ${describeValueShape(examples[0]?.input)}`;

            const outputContractField = getAlternativeProperty(parsed, [
              'outputContract',
              'output_contract',
              'output',
            ]);
            const outputContractTypeVal = outputContractField
              ? getAlternativeProperty(outputContractField, [
                  'type',
                  'outputType',
                  'output_type',
                ])
              : undefined;
            const outputContractType = outputContractField
              ? normalizeOutputContractType(outputContractTypeVal)
              : inferOutputContractType(examples);

            const outputShapeDescriptionVal = outputContractField
              ? getAlternativeProperty(outputContractField, [
                  'shapeDescription',
                  'shape_description',
                  'shape',
                  'description',
                  'desc',
                ])
              : undefined;
            const outputShapeDescription =
              typeof outputShapeDescriptionVal === 'string' &&
              outputShapeDescriptionVal.trim().length > 0
                ? outputShapeDescriptionVal.trim()
                : `Expected output shape: ${describeValueShape(examples[0]?.output)}`;

            const constraintsField = getAlternativeProperty(parsed, [
              'constraints',
              'constraint_rules',
            ]);
            const constraints = Array.isArray(constraintsField)
              ? constraintsField.map((item) => String(item)).filter(Boolean)
              : [];

            const edgeCasesField = getAlternativeProperty(parsed, [
              'edgeCases',
              'edge_cases',
              'edgecases',
            ]);
            const edgeCases = Array.isArray(edgeCasesField)
              ? edgeCasesField.map((item) => String(item)).filter(Boolean)
              : [];

            spec = {
              version: '2026.1',
              title,
              problemStatement,
              algorithmPattern,
              difficulty,
              inputContract: {
                type: inputContractType,
                shapeDescription,
              },
              outputContract: {
                type: outputContractType,
                shapeDescription: outputShapeDescription,
              },
              examples,
              constraints,
              edgeCases,
            };
          }
        }
      }
    } catch {
      spec = null;
    }
  }

  // If JSON parsing failed completely, try parsing markdown directly
  if (!spec) {
    spec = parseWorkshopSpecFromMarkdownFallback(raw, fallbackAlgorithmPattern, fallbackDifficulty);
  }

  // If we couldn't produce any spec, return null
  if (!spec) {
    return null;
  }

  // Ensure Spec Inputs are fully coherent with multi-parameter algorithms:
  const requiresObjectInput = [
    'sliding-window',
    'top-k-elements',
    'k-way-merge',
  ].includes(spec.algorithmPattern);

  const hasArrayInputs = spec.examples.every(
    (ex) => Array.isArray(ex.input),
  );

  if (requiresObjectInput && hasArrayInputs) {
    const isTopK = spec.algorithmPattern === 'top-k-elements';
    const paramName = isTopK ? 'k' : 'target';
    
    // Find numbers in output or statement, otherwise assign defaults based on data structures
    const defaultValue = isTopK ? 2 : 6;

    spec.examples = spec.examples.map((ex, index) => {
      const arrayVal = ex.input;
      let targetVal = defaultValue;
      if (typeof ex.output === 'number') {
        targetVal = ex.output;
      } else if (index === 0 && !isTopK) {
        // Try looking for any target in the problem statement
        const statementNumber = spec?.problemStatement.match(/(?:target|limit|threshold|k|window)\s+(?:of|is|=)?\s*(\d+)/i);
        if (statementNumber?.[1]) {
          targetVal = parseInt(statementNumber[1], 10);
        }
      }
      
      return {
        input: {
          array: arrayVal,
          [paramName]: targetVal,
        },
        output: ex.output,
      };
    });

    spec.inputContract.type = 'object';
    spec.inputContract.shapeDescription = `Single input object shape: { array: Array, ${paramName}: number }`;
  }

  return spec;
}
