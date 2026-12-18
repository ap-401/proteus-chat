import { createGateway, stepCountIs, streamText, tool } from "ai";
import { z } from "zod";
import { config } from "@/lib/config";
import { describeError, logger } from "@/lib/logging";

/**
 * Provider-agnostic model access through the Vercel AI Gateway (Gate V).
 *
 * The gateway supplies routing, failover, and spend attribution. The
 * application never hard-wires a provider SDK; model ids are data.
 */

export type AiMessageContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "file"; data: Uint8Array; mediaType: string; filename?: string }
    >;

export interface AiMessage {
  role: "user" | "assistant";
  content: AiMessageContent;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface ToolCallRecord {
  name: string;
  input: unknown;
  output?: unknown;
}

export interface ChatCompletion {
  text: string;
  /** Actual model that served the turn (may differ after failover). */
  modelId: string;
  usage: TokenUsage;
  toolCalls: ToolCallRecord[];
  latencyMs: number;
}

export interface GatewayAttribution {
  /** Stable internal user ID (never email/name). */
  userId: string;
  orgId: string;
  /** Low-cardinality tags for AI Gateway custom reporting. */
  tags: string[];
}

export interface StreamChatInput {
  modelId: string;
  messages: AiMessage[];
  onToken?: (token: string) => void;
  signal?: AbortSignal;
  attribution?: GatewayAttribution;
}

export interface AiGateway {
  streamChat(input: StreamChatInput): Promise<ChatCompletion>;
}

/**
 * A harmless built-in tool so the AI-behavior rubric can exercise tool calls
 * without touching customer data.
 */
const currentTimeTool = tool({
  description: "Return the current UTC time. Use when the user asks for the time.",
  inputSchema: z.object({}),
  execute: async () => ({ now: new Date().toISOString() }),
});

export type GatewayAttempt = (modelId: string, input: StreamChatInput) => Promise<ChatCompletion>;

/**
 * AI SDK 5's gateway endpoint is no longer accepted by AI Gateway for new
 * teams. AI SDK 7 defaults to /v4/ai; treat the old explicit value as stale
 * configuration so an env var cannot override the SDK's supported endpoint.
 */
const LEGACY_GATEWAY_BASE_URL = "https://ai-gateway.vercel.sh/v1/ai";
const DEFAULT_GATEWAY_BASE_URL = "https://ai-gateway.vercel.sh/v4/ai";

export function resolveGatewayBaseUrl(configured?: string): string {
  const baseURL = configured?.trim().replace(/\/+$/, "");
  if (!baseURL || baseURL === LEGACY_GATEWAY_BASE_URL) return DEFAULT_GATEWAY_BASE_URL;
  return baseURL;
}

/**
 * Build the AI Gateway reporting tags. Gateway allows at most 10 tags per
 * request; reserve two slots for org and environment and cap feature tags.
 */
export function buildGatewayTags(attribution: GatewayAttribution, environment: string): string[] {
  return [...attribution.tags.slice(0, 8), `org:${attribution.orgId}`, `env:${environment}`].slice(
    0,
    10,
  );
}

export class VercelAiGateway implements AiGateway {
  private readonly fallbacks: string[];
  private readonly attemptOverride?: GatewayAttempt;

  constructor(fallbacks: string[] = config.aiFallbackModels, attemptOverride?: GatewayAttempt) {
    this.fallbacks = fallbacks;
    this.attemptOverride = attemptOverride;
  }

  private provider() {
    return createGateway({
      apiKey: config.AI_GATEWAY_API_KEY,
      baseURL: resolveGatewayBaseUrl(config.AI_GATEWAY_BASE_URL),
    });
  }

  private async streamWithModel(modelId: string, input: StreamChatInput): Promise<ChatCompletion> {
    const startedAt = Date.now();
    const attribution = input.attribution;
    const result = streamText({
      model: this.provider()(modelId),
      messages: input.messages,
      tools: { current_time: currentTimeTool },
      stopWhen: stepCountIs(3),
      abortSignal: input.signal,
      providerOptions: attribution
        ? {
            gateway: {
              user: attribution.userId,
              tags: buildGatewayTags(attribution, config.NODE_ENV),
            },
          }
        : undefined,
    });

    let text = "";
    const toolCalls: ToolCallRecord[] = [];
    for await (const part of result.fullStream) {
      if (part.type === "text-delta") {
        text += part.text;
        input.onToken?.(part.text);
      } else if (part.type === "tool-call") {
        toolCalls.push({ name: part.toolName, input: part.input });
      } else if (part.type === "tool-result") {
        const call = toolCalls.find((c) => c.name === part.toolName && c.output === undefined);
        if (call) call.output = part.output;
      } else if (part.type === "error") {
        throw part.error;
      }
    }
    const usage = await result.usage;
    const completion: ChatCompletion = {
      text,
      modelId,
      usage: {
        inputTokens: usage.inputTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
        totalTokens: usage.totalTokens ?? 0,
      },
      toolCalls,
      latencyMs: Date.now() - startedAt,
    };
    return completion;
  }

  async streamChat(input: StreamChatInput): Promise<ChatCompletion> {
    const candidates = [
      input.modelId,
      ...this.fallbacks.filter((modelId) => modelId !== input.modelId),
    ];
    let lastError: unknown = null;

    for (const modelId of candidates) {
      let emittedAnyToken = false;
      const trackedInput: StreamChatInput = {
        ...input,
        onToken: (token) => {
          emittedAnyToken = true;
          input.onToken?.(token);
        },
      };
      try {
        const completion = this.attemptOverride
          ? await this.attemptOverride(modelId, trackedInput)
          : await this.streamWithModel(modelId, trackedInput);
        logger.info("ai_completion", {
          modelId: completion.modelId,
          latencyMs: completion.latencyMs,
          inputTokens: completion.usage.inputTokens,
          outputTokens: completion.usage.outputTokens,
          totalTokens: completion.usage.totalTokens,
          toolCalls: completion.toolCalls.map((c) => c.name),
        });
        return completion;
      } catch (error) {
        lastError = error;
        logger.warn("ai_provider_attempt_failed", {
          modelId,
          ...describeError(error),
        });
        // Fail over only before any output reached the caller; otherwise the
        // caller would see duplicated/contradictory content.
        if (emittedAnyToken) break;
      }
    }

    throw lastError instanceof Error ? lastError : new Error("All model providers failed");
  }
}

let defaultGateway: AiGateway | null = null;

export function getAiGateway(): AiGateway {
  if (!defaultGateway) defaultGateway = new VercelAiGateway();
  return defaultGateway;
}

export function setAiGatewayForTests(gateway: AiGateway | null): void {
  defaultGateway = gateway;
}
