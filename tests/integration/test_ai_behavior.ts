import { describe, expect, it } from "vitest";
import { VercelAiGateway, type ChatCompletion } from "@/lib/ai-gateway";
import { createTestContext } from "../helpers/context";

/**
 * AI-behavior regression rubric (constitution: Development Workflow & Quality
 * Gates). Covers tool calls, provider failover, streaming, and cost
 * attribution. Run before every merge.
 */
describe("AI-behavior regression rubric", () => {
  it("streams tokens progressively and in order", async () => {
    const ctx = await createTestContext({ reply: "alpha beta gamma" });
    const tokens: string[] = [];
    const result = await ctx.container.chat.sendMessage({
      orgId: ctx.alice.org_id,
      userId: ctx.alice.id,
      role: "user",
      modelId: "amazon/nova-pro",
      message: "Stream please",
      onToken: (token) => tokens.push(token),
    });

    expect(tokens.join("")).toBe("alpha beta gamma");
    expect(tokens.length).toBeGreaterThan(1);
    expect(result.completion.text).toBe("alpha beta gamma");
    expect(result.assistantMessage.content).toBe("alpha beta gamma");
  });

  it("passes image and text attachments as AI SDK content parts", async () => {
    const ctx = await createTestContext({ reply: "Seen both." });
    const imageBytes = new Uint8Array([1, 2, 3, 4]);
    const image = await ctx.container.attachments.upload(ctx.alice.org_id, ctx.alice.id, {
      fileName: "chart.png",
      contentType: "image/png",
      bytes: imageBytes,
    });
    const text = await ctx.container.attachments.upload(ctx.alice.org_id, ctx.alice.id, {
      fileName: "notes.md",
      contentType: "text/markdown",
      bytes: new TextEncoder().encode("# Notes"),
    });

    const result = await ctx.container.chat.sendMessage({
      orgId: ctx.alice.org_id,
      userId: ctx.alice.id,
      role: "user",
      modelId: "amazon/nova-pro",
      message: "Summarize the attachments",
      attachmentIds: [image.attachment.id, text.attachment.id],
    });

    expect(result.userMessage.attachments).toHaveLength(2);
    const content = ctx.gateway.calls[0]?.messages.at(-1)?.content;
    expect(Array.isArray(content)).toBe(true);
    expect(content).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "file",
          mediaType: "image/png",
          filename: "chart.png",
        }),
        expect.objectContaining({
          type: "text",
          text: expect.stringContaining("Attached file: notes.md"),
        }),
      ]),
    );
  });

  it("surfaces tool calls from the model", async () => {
    const toolCalls = [
      {
        name: "current_time",
        input: {},
        output: { now: "2026-12-15T00:00:00.000Z" },
      },
    ];
    const ctx = await createTestContext({ reply: "The time is now.", toolCalls });
    const result = await ctx.container.chat.sendMessage({
      orgId: ctx.alice.org_id,
      userId: ctx.alice.id,
      role: "user",
      modelId: "amazon/nova-pro",
      message: "What time is it?",
    });

    expect(result.completion.toolCalls).toEqual(toolCalls);
    const messages = await ctx.store.listMessages(ctx.alice.org_id, result.conversation.id);
    expect(messages.at(-1)?.author).toBe("assistant");
  });

  it("fails over to another provider before any output is emitted", async () => {
    const gateway = new VercelAiGateway(["fallback/model"], async (modelId, input) => {
      if (modelId === "primary/model") {
        throw new Error("provider degraded");
      }
      input.onToken?.("recovered");
      return {
        text: "recovered",
        modelId,
        usage: { inputTokens: 5, outputTokens: 1, totalTokens: 6 },
        toolCalls: [],
        latencyMs: 3,
      } satisfies ChatCompletion;
    });

    const result = await gateway.streamChat({
      modelId: "primary/model",
      messages: [{ role: "user", content: "Hello" }],
    });
    expect(result.modelId).toBe("fallback/model");
    expect(result.text).toBe("recovered");
  });

  it("does not fail over after partial output (no duplicated content)", async () => {
    const gateway = new VercelAiGateway(["fallback/model"], async (_modelId, input) => {
      input.onToken?.("partial");
      throw new Error("mid-stream failure");
    });

    await expect(
      gateway.streamChat({
        modelId: "primary/model",
        messages: [{ role: "user", content: "Hello" }],
      }),
    ).rejects.toThrow("mid-stream failure");
  });

  it("attributes token usage and the serving model to the assistant message", async () => {
    const ctx = await createTestContext({ reply: "Metered response." });
    const result = await ctx.container.chat.sendMessage({
      orgId: ctx.alice.org_id,
      userId: ctx.alice.id,
      role: "user",
      modelId: "amazon/nova-pro",
      message: "Meter this",
    });

    expect(result.completion.usage.totalTokens).toBeGreaterThan(0);
    expect(result.completion.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.assistantMessage.model_id).toBe("amazon/nova-pro");

    const messages = await ctx.store.listMessages(ctx.alice.org_id, result.conversation.id);
    const assistant = messages.find((m) => m.author === "assistant");
    expect(assistant?.model_id).toBe("amazon/nova-pro");

    const period = new Date().toISOString().slice(0, 7);
    const usage = await ctx.store.listUsage(ctx.alice.org_id, period);
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({
      user_id: ctx.alice.id,
      model_id: "amazon/nova-pro",
      total_tokens: result.completion.usage.totalTokens,
    });
  });
});