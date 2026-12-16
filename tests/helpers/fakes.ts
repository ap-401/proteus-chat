import type {
  AiGateway,
  ChatCompletion,
  StreamChatInput,
  ToolCallRecord,
} from "@/lib/ai-gateway";

export interface FakeGatewayOptions {
  reply?: string | ((input: StreamChatInput) => string);
  failModels?: string[];
  toolCalls?: ToolCallRecord[];
}

/** Deterministic AI Gateway used by contract and journey tests. */
export class FakeAiGateway implements AiGateway {
  public readonly calls: StreamChatInput[] = [];

  constructor(private readonly options: FakeGatewayOptions = {}) {}

  async streamChat(input: StreamChatInput): Promise<ChatCompletion> {
    this.calls.push(input);
    if (this.options.failModels?.includes(input.modelId)) {
      throw new Error(`simulated provider failure for ${input.modelId}`);
    }
    const text =
      typeof this.options.reply === "function"
        ? this.options.reply(input)
        : (this.options.reply ?? "Hello from the assistant.");
    const tokens = text.match(/\S+\s*/g) ?? [text];
    for (const token of tokens) input.onToken?.(token);
    return {
      text,
      modelId: input.modelId,
      usage: {
        inputTokens: input.messages.length * 10,
        outputTokens: tokens.length,
        totalTokens: input.messages.length * 10 + tokens.length,
      },
      toolCalls: this.options.toolCalls ?? [],
      latencyMs: 1,
    };
  }
}