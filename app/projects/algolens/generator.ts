import { AlgorithmPattern, Difficulty } from './algorithms';

export type GeneratedProblem = {
  title: string;
  problemStatement: string;
  examples: string[];
  canonicalMapping: string[];
  starterCode: string;
  solutionCode: string;
};

export type GenerationRequest = {
  topic: string;
  algorithm: AlgorithmPattern;
  difficulty: Difficulty;
};

export const defaultModelId = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';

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
}: GenerationRequest) {
  const cleanTopic = topic.trim() || 'music';
  const requiredStarterFunctionName = 'solveChallenge';

  return [
    {
      role: 'system' as const,
      content:
        'You are AlgoLens, an expert algorithms tutor. Generate concise original learning problems that map everyday interests to canonical CS algorithm patterns. Use the exact plain-text section headings requested. Keep the answer compact. Do not output JSON.',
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
one short paragraph with concrete inputs and goal

EXAMPLES:
- Input: <valid JavaScript literal or literals> Output: <valid JavaScript literal>
- Input: <valid JavaScript literal or literals> Output: <valid JavaScript literal>
- Input: <valid JavaScript literal or literals> Output: <valid JavaScript literal>
- Input: <valid JavaScript literal or literals> Output: <valid JavaScript literal>

MAPPING:
- how the story data maps to the canonical input
- what the target output represents
- why ${algorithm.label} is the right pattern

STARTER_CODE:
valid JavaScript function scaffold, no markdown fence

SOLUTION_CODE:
valid JavaScript function solution, no markdown fence

The STARTER_CODE must follow all rules:
- Must be a function declaration named ${requiredStarterFunctionName}.
- Must include at least one parameter.
- Must include a return statement.
- Must be runnable JavaScript in a browser console.
- Must NOT include top-level variables/constants outside the function.
- Must NOT include prose like "no starter code required".

Use this exact shape (you may rename parameter, keep function name):
function ${requiredStarterFunctionName}(input) {
  // TODO: implement
  return input;
}

The SOLUTION_CODE must follow all rules:
- Must be a function declaration named ${requiredStarterFunctionName}.
- Must solve the exact problem you generated.
- Must be runnable JavaScript in a browser console.
- Must include a return statement.

Constraints:
- Make the problem genuinely about the user's topic.
- Keep the canonical algorithm mapping explicit and technically correct.
- Avoid paid APIs, backend references, or pretending data was fetched.
- Keep starter code under 25 lines and runnable in a browser console.
- Keep solution code under 40 lines and runnable in a browser console.
- Use arrays/objects/grids/trees/lists as appropriate for the selected pattern.`,
    },
  ];
}

function ensureStarterFunction(starterCode: string, problemTitle: string) {
  const hasFunctionDeclaration = /\bfunction\s+[A-Za-z_$][\w$]*\s*\(/.test(
    starterCode
  );
  const hasReturnStatement = /\breturn\b/.test(starterCode);
  const startsWithFunction = /^\s*function\b/.test(starterCode);
  const isSyntaxValid = (() => {
    try {
      // Parse-only check; does not execute the function body.
      // If malformed tokens like stray `]` appear, this throws.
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
    isSyntaxValid
  ) {
    return starterCode;
  }

  return `function solveChallenge(input) {
  // TODO: implement ${problemTitle.toLowerCase()}
  return input;
}`;
}

function ensureSolutionFunction(solutionCode: string) {
  const hasFunctionDeclaration = /^\s*function\s+[A-Za-z_$][\w$]*\s*\(/.test(
    solutionCode
  );
  const hasReturnStatement = /\breturn\b/.test(solutionCode);
  const isSyntaxValid = (() => {
    try {
      new Function(`${solutionCode}\nreturn true;`);
      return true;
    } catch {
      return false;
    }
  })();

  if (hasFunctionDeclaration && hasReturnStatement && isSyntaxValid) {
    return solutionCode;
  }

  return `function solveChallenge(input) {
  if (Array.isArray(input)) {
    return input.length;
  }
  return input;
}`;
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

function buildExamplesFromSolution(solutionCode: string) {
  const functionName = inferFunctionName(solutionCode);
  if (!functionName) {
    return [] as string[];
  }

  try {
    const fn = new Function(
      `${solutionCode}\n;return typeof ${functionName} !== 'undefined' ? ${functionName} : undefined;`
    )();

    if (typeof fn !== 'function') {
      return [];
    }

    const candidateArgs: unknown[][] = [
      [[1, 2, 3]],
      [[3, 1, 2, 1]],
      [['a', 'b', 'a']],
      [[5, 4, 3, 2, 1]],
      [[2, 2, 2, 2]],
      [0],
      [1],
    ];

    const examples: string[] = [];
    for (const args of candidateArgs) {
      if (examples.length >= 4) {
        break;
      }

      try {
        const expected = fn(...args);
        if (expected === undefined) {
          continue;
        }

        const inputPayload = args.length === 1 ? args[0] : args;
        examples.push(
          `Input: ${formatLiteral(inputPayload)} Output: ${formatLiteral(expected)}`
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
  return text
    .replace(/\*\*/g, '')
    .replace(/\n\s*[-]{3,}\s*\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function parseGeneratedProblem(raw: string): GeneratedProblem {
  const trimmed = raw.trim();
  const normalized = trimmed.replace(/\r/g, '');

  const sectionPattern =
    /(?:\*\*)?\b(TITLE|PROBLEM|EXAMPLES|MAPPING|STARTER_CODE|SOLUTION_CODE)\b(?:\*\*)?\s*:\s*/gi;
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
        trimmed.slice(jsonStart, jsonEnd + 1)
      ) as Partial<GeneratedProblem>;

      if (
        parsed.title &&
        parsed.problemStatement &&
        Array.isArray(parsed.examples) &&
        Array.isArray(parsed.canonicalMapping) &&
        parsed.starterCode &&
        parsed.solutionCode
      ) {
        return {
          title: normalizeTitleText(parsed.title),
          problemStatement: normalizeProblemBody(parsed.problemStatement),
          examples: parsed.examples.map(String).slice(0, 4),
          canonicalMapping: parsed.canonicalMapping.map(String).slice(0, 5),
          starterCode: parsed.starterCode,
          solutionCode: parsed.solutionCode,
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
  const problemStatement =
    normalizeProblemBody(readSection('PROBLEM')) ||
    normalizeProblemBody(trimmed.match(/problem\s*:\s*([\s\S]{20,500})/im)?.[1]?.trim() ?? '') ||
    'Use the selected algorithm pattern to solve this generated challenge.';
  const examples = readList('EXAMPLES');
  const canonicalMapping = readList('MAPPING');
  const starterCode =
    extractStarterCode() ||
    `function solve(input) {\n  // TODO: implement ${title.toLowerCase()}\n  return input;\n}`;
  const solutionCodeSection = readSection('SOLUTION_CODE');
  const solutionFenceMatch = solutionCodeSection.match(
    /```(?:js|javascript)?\s*([\s\S]*?)```/i
  );
  const rawSolutionCode =
    solutionFenceMatch?.[1]?.trim() ||
    solutionCodeSection.replace(/^```(?:js|javascript)?|```$/g, '').trim();
  const safeStarterCode = ensureStarterFunction(starterCode, title);
  const safeSolutionCode = ensureSolutionFunction(rawSolutionCode || safeStarterCode);
  const inferredExamples = buildExamplesFromSolution(safeSolutionCode);
  const mergedExamples = [...examples, ...inferredExamples]
    .map((example) => cleanInlineMarkdown(example))
    .filter(Boolean)
    .slice(0, 4);

  return {
    title,
    problemStatement,
    examples:
      mergedExamples.length >= 3
        ? mergedExamples
        : [
            'Input: [1, 2, 3] Output: 3',
            'Input: [3, 1, 2, 1] Output: 3',
            'Input: [] Output: 0',
            'Input: [2, 2, 2] Output: 3',
          ],
    canonicalMapping:
      canonicalMapping.length > 0
        ? canonicalMapping.slice(0, 5)
        : ['Map the story entities to a canonical algorithm input and output shape.'],
    starterCode: safeStarterCode,
    solutionCode: safeSolutionCode,
  };
}
