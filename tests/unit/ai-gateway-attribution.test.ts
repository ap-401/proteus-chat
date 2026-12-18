import { describe, expect, it } from "vitest";
import {
  buildGatewayTags,
  resolveGatewayBaseUrl,
  VercelAiGateway,
  type ChatCompletion,
  type StreamChatInput,
} from "@/lib/ai-gateway";

describe("AI Gateway endpoint", () => {
  it("uses the AI SDK 7 gateway endpoint by default", () => {
    expect(resolveGatewayBaseUrl()).toBe("https://ai-gateway.vercel.sh/v4/ai");
    expect(resolveGatewayBaseUrl("  ")).toBe("https://ai-gateway.vercel.sh/v4/ai");
  });

  it("upgrades the legacy AI SDK 5 endpoint", () => {
    expect(resolveGatewayBaseUrl("https://ai-gateway.vercel.sh/v1/ai")).toBe(
      "https://ai-gateway.vercel.sh/v4/ai",
    );
    expect(resolveGatewayBaseUrl("https://ai-gateway.vercel.sh/v1/ai/")).toBe(
      "https://ai-gateway.vercel.sh/v4/ai",
    );
  });

  it("preserves an intentional custom gateway endpoint", () => {
    expect(resolveGatewayBaseUrl("https://gateway.example.com/v4/ai/")).toBe(
      "https://gateway.example.com/v4/ai",
    );
  });
});

describe("AI Gateway attribution", () => {
  it("passes user, organization, environment, and feature tags to the gateway", async () => {
    let seen: StreamChatInput | null = null;
    const gateway = new VercelAiGateway([], async (_modelId, input) => {
      seen = input;
      const completion: ChatCompletion = {
        text: "ok",
        modelId: "test/model",
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        toolCalls: [],
        latencyMs: 1,
      };
      return completion;
    });

    await gateway.streamChat({
      modelId: "test/model",
      messages: [{ role: "user", content: "Hello" }],
      attribution: {
        userId: "user-1",
        orgId: "org-a",
        tags: ["feature:chat", "feature:custom"],
      },
    });

    expect(seen).not.toBeNull();
    expect(seen!.attribution).toEqual({
      userId: "user-1",
      orgId: "org-a",
      tags: ["feature:chat", "feature:custom"],
    });
  });

  it("adds org and environment tags", () => {
    expect(
      buildGatewayTags({ userId: "user-1", orgId: "org-a", tags: ["feature:chat"] }, "production"),
    ).toEqual(["feature:chat", "org:org-a", "env:production"]);
  });

  it("caps tags to the gateway limit of 10", () => {
    const tags = buildGatewayTags(
      {
        userId: "user-1",
        orgId: "org-a",
        tags: Array.from({ length: 20 }, (_, index) => `tag-${index}`),
      },
      "test",
    );
    expect(tags).toHaveLength(10);
    expect(tags).toContain("org:org-a");
    expect(tags).toContain("env:test");
  });
});
