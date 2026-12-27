import type { ChallengeSpec } from './challenge-spec';

export type StageProblemPayload = {
  title: string;
  problemStatement: string;
};

export type StageContractPayload = {
  inputContract: ChallengeSpec['inputContract'];
  outputContract: ChallengeSpec['outputContract'];
  constraints: string[];
};

function parseJsonBlock(raw: string) {
  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }

  const block = raw.slice(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(block);
  } catch {
    try {
      return new Function(`return (${block});`)();
    } catch {
      return null;
    }
  }
}

function parseJsonArrayBlock(raw: string) {
  const firstBracket = raw.indexOf('[');
  const lastBracket = raw.lastIndexOf(']');
  if (firstBracket === -1 || lastBracket === -1 || lastBracket <= firstBracket) {
    return null;
  }

  const block = raw.slice(firstBracket, lastBracket + 1);
  try {
    return JSON.parse(block);
  } catch {
    try {
      return new Function(`return (${block});`)();
    } catch {
      return null;
    }
  }
}

export function parseStageAProblemPayload(raw: string): StageProblemPayload | null {
  const titleMatch = raw.match(/TITLE\s*:\s*(.+)/i);
  const statementMatch = raw.match(/PROBLEM_STATEMENT\s*:\s*([\s\S]*)$/i);

  const title = titleMatch?.[1]?.trim() ?? '';
  const problemStatement = statementMatch?.[1]?.trim() ?? '';

  if (!title || !problemStatement) {
    return null;
  }

  return {
    title,
    problemStatement,
  };
}

export function parseStageBContractPayload(raw: string): StageContractPayload | null {
  const parsed = parseJsonBlock(raw) as {
    inputContract?: { type?: string; shapeDescription?: string };
    outputContract?: { type?: string; shapeDescription?: string };
    constraints?: unknown;
  } | null;

  if (
    !parsed?.inputContract?.type ||
    !parsed.inputContract.shapeDescription ||
    !parsed?.outputContract?.type ||
    !parsed.outputContract.shapeDescription
  ) {
    return null;
  }

  const constraints = Array.isArray(parsed.constraints)
    ? parsed.constraints
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
        .slice(0, 4)
    : [];

  return {
    inputContract: {
      type: parsed.inputContract.type as ChallengeSpec['inputContract']['type'],
      shapeDescription: parsed.inputContract.shapeDescription,
    },
    outputContract: {
      type: parsed.outputContract.type as ChallengeSpec['outputContract']['type'],
      shapeDescription: parsed.outputContract.shapeDescription,
    },
    constraints,
  };
}

export function parseStageCExamplesPayload(
  raw: string,
): ChallengeSpec['examples'] | null {
  const parsed = parseJsonArrayBlock(raw) as Array<{
    input?: unknown;
    output?: unknown;
  }> | null;

  if (!Array.isArray(parsed)) {
    return null;
  }

  const examples = parsed
    .filter((item) => item && 'input' in item && 'output' in item)
    .map((item) => ({ input: item.input, output: item.output }))
    .slice(0, 4);

  return examples.length >= 3 ? examples : null;
}
