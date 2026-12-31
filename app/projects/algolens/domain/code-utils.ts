export function inferFunctionName(starterCode: string) {
  const functionMatch = starterCode.match(/function\s+([A-Za-z_$][\w$]*)\s*\(/);
  if (functionMatch?.[1]) {
    return functionMatch[1];
  }

  const constArrowMatch = starterCode.match(
    /const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/,
  );
  if (constArrowMatch?.[1]) {
    return constArrowMatch[1];
  }

  return '';
}

export function sanitizeRunnableCode(source: string) {
  let code = source.replace(/\r/g, '').trim();

  const fenced = code.match(/```(?:js|javascript)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    code = fenced[1].trim();
  }

  code = code
    .replace(/^(?:STARTER_CODE|SOLUTION_CODE)\s*:\s*/gim, '')
    .replace(/^\s*code\s*$/gim, '')
    .trim();

  const firstFunctionIndex = code.search(/\bfunction\s+[A-Za-z_$][\w$]*\s*\(/);
  if (firstFunctionIndex > 0) {
    code = code.slice(firstFunctionIndex).trim();
  }

  const functionStart = code.search(/\bfunction\s+[A-Za-z_$][\w$]*\s*\(/);
  if (functionStart >= 0) {
    let depth = 0;
    let seenOpeningBrace = false;
    let endIndex = -1;

    for (let index = functionStart; index < code.length; index += 1) {
      const char = code[index];

      if (char === '{') {
        depth += 1;
        seenOpeningBrace = true;
      } else if (char === '}') {
        depth -= 1;
        if (seenOpeningBrace && depth === 0) {
          endIndex = index;
          break;
        }
      }
    }

    if (endIndex > functionStart) {
      code = code.slice(functionStart, endIndex + 1).trim();
    }
  }

  return code;
}
