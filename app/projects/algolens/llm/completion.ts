import type {
  CompletionRequest,
  CompletionResponse,
  LlmMessage,
  WebLLMEngine,
} from './types';

type CompletionTextRequest = {
  messages: LlmMessage[];
  temperature: number;
  maxTokens: number;
  stream?: boolean;
  responseFormat?: CompletionRequest['response_format'];
};

export async function readCompletionText(response: CompletionResponse) {
  if (Symbol.asyncIterator in response) {
    let text = '';
    for await (const chunk of response) {
      text += chunk.choices[0]?.delta?.content ?? '';
    }
    return text;
  }

  return response.choices[0]?.message?.content ?? '';
}

export async function requestCompletionText(
  engine: WebLLMEngine,
  request: CompletionTextRequest
) {
  const response = await engine.chat.completions.create({
    messages: request.messages,
    temperature: request.temperature,
    max_tokens: request.maxTokens,
    stream: request.stream,
    response_format: request.responseFormat,
  });

  return readCompletionText(response);
}
