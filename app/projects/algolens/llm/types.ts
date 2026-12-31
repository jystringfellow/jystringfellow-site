export type LlmMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type CompletionResponse =
  | { choices: { message: { content?: string } }[] }
  | AsyncIterable<{ choices: { delta?: { content?: string } }[] }>;

export type CompletionRequest = {
  messages: LlmMessage[];
  temperature: number;
  max_tokens: number;
  stream?: boolean;
  response_format?: { type: 'json_object'; schema?: string };
};

export type WebLLMEngine = {
  chat: {
    completions: {
      create: (request: CompletionRequest) => Promise<CompletionResponse>;
    };
  };
  interruptGenerate: () => void;
};
