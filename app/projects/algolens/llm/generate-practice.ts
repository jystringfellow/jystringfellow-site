import type { AlgorithmPattern, Difficulty } from '../algorithms.ts';
import type { AlgoLensWorkspaceTestCase } from '../AlgoLensWorkspace.tsx';
import { runBrowserTests } from '../domain/browser-runner.ts';
import { requestCompletionText } from './completion.ts';
import type { WebLLMEngine } from './types.ts';

type ExerciseDraft = {
  title: string;
  problem: string;
  input: string;
  output: string;
  exampleInputs: unknown[];
};

export type GeneratedExercise = Omit<ExerciseDraft, 'exampleInputs'> & {
  examples: AlgoLensWorkspaceTestCase[];
  solution: string;
  hints: [string, string];
  walkthrough: string;
  patternReason?: string;
};

type ExerciseRequest = {
  topic: string;
  algorithm: AlgorithmPattern;
  difficulty: Difficulty;
  signal: AbortSignal;
  onProgress: (message: string) => void;
  transferFrom?: { title: string; problem: string };
};

const string = { type: 'string' };
const draftSchema = JSON.stringify({
  type: 'object',
  properties: {
    title: string,
    problem: string,
    input: string,
    output: string,
    examples: {
      type: 'array',
      minItems: 3,
      maxItems: 4,
      items: {
        type: 'object',
        properties: { input: { type: 'object', additionalProperties: true } },
        required: ['input'],
        additionalProperties: false,
      },
    },
  },
  required: ['title', 'problem', 'input', 'output', 'examples'],
  additionalProperties: false,
});

const guidanceSchema = {
  type: 'object',
  properties: {
    usesPattern: { type: 'boolean' },
    problem: string,
    input: string,
    output: string,
    outputTypes: {
      type: 'array',
      minItems: 1,
      items: {
        enum: ['array', 'object', 'string', 'number', 'boolean', 'null'],
      },
    },
    firstHint: string,
    secondHint: string,
    walkthrough: string,
  },
  required: [
    'usesPattern',
    'problem',
    'input',
    'output',
    'outputTypes',
    'firstHint',
    'secondHint',
    'walkthrough',
  ],
  additionalProperties: false,
};
const transferGuidanceSchema = JSON.stringify({
  ...guidanceSchema,
  properties: { ...guidanceSchema.properties, patternReason: string },
  required: [...guidanceSchema.required, 'patternReason'],
});

function readObject(raw: string): Record<string, unknown> {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('The model did not return a JSON object.');
  }
  return value as Record<string, unknown>;
}

function readText(value: unknown, name: string) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`The model returned an invalid ${name}.`);
  }
  return value.trim();
}

export function parseExerciseDraft(raw: string): ExerciseDraft {
  const draft = readObject(raw);
  if (
    !Array.isArray(draft.examples) ||
    draft.examples.length < 3 ||
    draft.examples.length > 4
  ) {
    throw new Error('The problem needs three or four example inputs.');
  }

  const inputs = new Set<string>();
  const exampleInputs = draft.examples.map((example: unknown) => {
    if (!example || typeof example !== 'object' || !('input' in example)) {
      throw new Error('A generated example is missing its input.');
    }
    const { input } = example;
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).length === 0
    ) {
      throw new Error('Each example input must be a nonempty JSON object.');
    }
    const key = JSON.stringify(input, (_, value) => {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        return value;
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((name) => [name, value[name]])
      );
    });
    if (inputs.has(key))
      throw new Error('The model repeated an example input.');
    inputs.add(key);
    return input;
  });

  return {
    title: readText(draft.title, 'title'),
    problem: readText(draft.problem, 'problem statement'),
    input: readText(draft.input, 'input description'),
    output: readText(draft.output, 'output description'),
    exampleInputs,
  };
}

export function parseExerciseSolution(raw: string) {
  const fenced = raw.match(/```(?:javascript|js)?[ \t]*\r?\n([\s\S]*?)```/i);
  const solution = readText(fenced?.[1] ?? raw, 'reference solution')
    .split(/\n(?=\s*\/\/\s*(?:test cases|examples)\b|console\.log\()/i)[0]
    .trim();
  if (!/\bfunction\s+solveChallenge\s*\(\s*[\w$]+\s*\)/.test(solution)) {
    throw new Error(
      'The reference solution must declare solveChallenge with one argument.'
    );
  }

  return solution;
}

export function parseExerciseGuidance(
  raw: string,
  examples: AlgoLensWorkspaceTestCase[],
  transfer = false
) {
  const payload = readObject(raw);
  if (payload.usesPattern !== true) {
    throw new Error(
      'The reference solution did not use the selected algorithm pattern.'
    );
  }
  const outputTypes = payload.outputTypes;
  if (
    !Array.isArray(outputTypes) ||
    examples.some(({ expected }) => {
      const type = Array.isArray(expected)
        ? 'array'
        : expected === null
          ? 'null'
          : typeof expected;
      return !outputTypes.includes(type);
    })
  ) {
    throw new Error(
      'The declared return type disagreed with the reference output.'
    );
  }
  return {
    problem: readText(payload.problem, 'reviewed problem statement'),
    input: readText(payload.input, 'reviewed input description'),
    output: readText(payload.output, 'reviewed output description'),
    hints: [
      readText(payload.firstHint, 'first hint'),
      readText(payload.secondHint, 'second hint'),
    ] as [string, string],
    walkthrough: readText(payload.walkthrough, 'walkthrough'),
    patternReason: transfer
      ? readText(payload.patternReason, 'pattern rationale')
      : undefined,
  };
}

export async function generatePractice(
  engine: WebLLMEngine,
  {
    topic,
    algorithm,
    difficulty,
    signal,
    onProgress,
    transferFrom,
  }: ExerciseRequest
): Promise<GeneratedExercise> {
  let lastIssue = '';
  const concealPattern = transferFrom
    ? `The learner has to identify the technique. Do not name or recommend any algorithm in the title, problem, input, output, or example data.`
    : '';

  for (let attempt = 0; attempt < 3; attempt++) {
    signal.throwIfAborted();
    try {
      onProgress(
        attempt === 0
          ? 'Designing your problem…'
          : `Redrafting the problem (attempt ${attempt + 1} of 3)…`
      );
      const draft = parseExerciseDraft(
        await requestCompletionText(engine, {
          messages: [
            {
              role: 'system',
              content: `You design JavaScript algorithm exercises. The required algorithm is ${algorithm.label}. ${algorithm.canonicalConcept} Build an exercise whose reference solution will really use that technique. Return a JSON object only.`,
            },
            {
              role: 'user',
              content: `Design a ${difficulty} exercise that directly applies this technique: ${algorithm.canonicalConcept} First pick an objective that requires that technique, then use ${JSON.stringify(topic)} as the setting and data. The task must still require ${algorithm.label} when the story is removed.
Write the title and problem. Prefer a unique numeric or boolean answer over choosing among multiple equally valid answers. If returning a choice, state how to break ties and what to return if no choices qualify. Use one or two short plain-text sentences each for the input and output. Name the input object keys and specify the exact return value. Include ordering, no-answer behavior, and tie-breaking where relevant.
Return title, problem, input, output, and examples. Give exactly three compact examples with varied outcomes. Use small arrays and short labels. Each example has one key "input" whose value is an object containing the real argument fields and values. Use actual JSON arrays and objects, with no strings containing serialized data.${lastIssue ? ` Previous attempt: ${lastIssue}` : ''}
${
  transferFrom
    ? `Generate a substantially different task from this earlier exercise: ${JSON.stringify(transferFrom)}. Change the scenario and the concrete input or goal.
${concealPattern}`
    : ''
}`,
            },
          ],
          temperature: 0.45,
          maxTokens: 800,
          responseFormat: { type: 'json_object', schema: draftSchema },
        })
      );
      signal.throwIfAborted();

      const contract = `Pattern: ${algorithm.label}. Technique: ${algorithm.canonicalConcept}
Problem: ${draft.problem}
Input: ${draft.input}
Output: ${draft.output}
One example argument to illustrate its shape: ${JSON.stringify(draft.exampleInputs[0])}`;

      onProgress('Writing the reference solution…');
      const solution = parseExerciseSolution(
        await requestCompletionText(engine, {
          messages: [
            {
              role: 'system',
              content:
                'Write complete, runnable JavaScript source. Start with function solveChallenge(input) and put helpers inside the function. Return only the source code. End after the function definition. Do not include tests, calls, or logs.',
            },
            {
              role: 'user',
              content: `${contract}
Implement the requested pattern, handle the full input range, and return JSON-compatible values. Derive results from the input with the stated technique. Follow the described state transitions instead of using brute force or solving a different problem. The argument is an object as shown in the examples. Return a native JS value, never JSON.stringify(result). If the output is an array or object return it directly. Use plain JavaScript with all helpers included.`,
            },
          ],
          temperature: 0.2,
          maxTokens: 1000,
        })
      );

      onProgress('Running the reference solution on the examples…');
      const cases = draft.exampleInputs.map((input, index) => ({
        description: `Example ${index + 1}`,
        args: [input],
        expected: null,
      }));
      const results = await runBrowserTests(
        solution,
        'solveChallenge',
        cases,
        signal
      );
      const examples = results.map(({ actual, error }, index) => {
        if (error || actual === undefined) {
          throw new Error(
            `Reference failed on example ${index + 1}: ${error ?? 'no output'}`
          );
        }
        return { ...cases[index], expected: JSON.parse(actual) as unknown };
      });
      if (new Set(results.map(({ actual }) => actual)).size < 2) {
        throw new Error(
          'All example outputs were identical. Choose inputs that demonstrate different outcomes.'
        );
      }

      signal.throwIfAborted();
      onProgress('Reviewing the exercise and writing hints…');
      const guidance = parseExerciseGuidance(
        await requestCompletionText(engine, {
          messages: [
            {
              role: 'system',
              content:
                'Review a generated algorithm exercise and write concise learner-facing instructions. Return a JSON object.',
            },
            {
              role: 'user',
              content: `${contract}
Reference code:
${solution}
Observed returns:
${JSON.stringify(examples.map(({ args, expected }) => [args[0], expected]))}
Set usesPattern to true only if the reference actually implements the requested pattern. Rewrite problem, input, and output so that they describe the operation the reference code actually computes, with exact input keys and output meaning. List the permitted return types in outputTypes and describe exactly what to return, including tie-breaking and no-answer behavior. The prose and types must match the observed returns. Do not paste a single example value into the input or output description. Keep the theme. Write firstHint and secondHint as one sentence each. Explain the code and its complexity in walkthrough in at most three sentences.
${concealPattern}
${transferFrom ? 'In patternReason, name a specific clue in this exercise and explain why it makes the intended algorithm useful. This explanation is shown after the learner answers.' : ''}`,
            },
          ],
          temperature: 0.25,
          maxTokens: 900,
          responseFormat: {
            type: 'json_object',
            schema: transferFrom
              ? transferGuidanceSchema
              : JSON.stringify(guidanceSchema),
          },
        }),
        examples,
        Boolean(transferFrom)
      );
      signal.throwIfAborted();
      if (transferFrom) {
        const normalize = (value: string) =>
          value
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
        const publicText = normalize(
          JSON.stringify([
            draft.title,
            guidance.problem,
            guidance.input,
            guidance.output,
            examples,
          ])
        );
        const algorithmName = normalize(algorithm.label);
        const algorithmAbbreviation = algorithm.id.startsWith('tree-')
          ? algorithm.id.slice(5)
          : '';
        if (
          normalize(draft.title) === normalize(transferFrom.title) ||
          normalize(guidance.problem) === normalize(transferFrom.problem) ||
          publicText.includes(algorithmName) ||
          (algorithmAbbreviation &&
            publicText.split(' ').includes(algorithmAbbreviation))
        ) {
          throw new Error(
            'The follow-up repeated the exercise or revealed its algorithm.'
          );
        }
      }
      return { title: draft.title, examples, solution, ...guidance };
    } catch (error) {
      signal.throwIfAborted();
      lastIssue = error instanceof Error ? error.message.slice(0, 160) : '';
    }
  }

  throw new Error(
    `The model could not produce a runnable exercise after three attempts. ${lastIssue || 'Try generating again with a simpler topic or difficulty.'}`
  );
}
