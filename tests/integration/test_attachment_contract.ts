import { describe, expect, it } from "vitest";
import { POST as uploadAttachment } from "@/app/api/attachments/route";
import { GET as downloadAttachment } from "@/app/api/attachments/[id]/route";
import { POST as chat } from "@/app/api/chat/route";
import { GET as readConversation } from "@/app/api/conversations/[id]/route";
import { createTestContext, jsonRequest, paramsFor, readSse, requestAs } from "../helpers/context";

function uploadRequest(user: Parameters<typeof requestAs>[0], file: File) {
  const form = new FormData();
  form.set("file", file);
  return requestAs(user, "/api/attachments", { method: "POST", body: form });
}

describe("contract: chat attachments", () => {
  it("uploads, sends, persists, and serves an image attachment", async () => {
    const ctx = await createTestContext({ reply: "I can see it." });
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const file = new File([bytes], "pixel.png", { type: "image/png" });

    const uploadResponse = await uploadAttachment(await uploadRequest(ctx.alice, file));
    expect(uploadResponse.status).toBe(201);
    const { attachment } = await uploadResponse.json();
    expect(attachment).toMatchObject({
      file_name: "pixel.png",
      content_type: "image/png",
      kind: "image",
      size_bytes: bytes.byteLength,
      url: expect.stringMatching(/^\/api\/attachments\//),
    });

    const chatResponse = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "What is this?",
        attachment_ids: [attachment.id],
      }),
    );
    const events = await readSse(chatResponse);
    const conversationId = events.find((event) => event.type === "done")?.conversation_id as string;
    expect(conversationId).toBeTruthy();
    expect(ctx.gateway.calls[0]?.messages.at(-1)?.content).toEqual([
      { type: "text", text: "What is this?" },
      {
        type: "file",
        data: bytes,
        mediaType: "image/png",
        filename: "pixel.png",
      },
    ]);

    const stored = await ctx.store.listMessages(ctx.alice.org_id, conversationId);
    expect(stored[0].attachments).toEqual([
      expect.objectContaining({ id: attachment.id, file_name: "pixel.png" }),
    ]);

    const detailResponse = await readConversation(
      await requestAs(ctx.alice, `/api/conversations/${conversationId}`),
      paramsFor(conversationId),
    );
    const detail = await detailResponse.json();
    expect(detail.messages[0].attachments[0]).toMatchObject({ id: attachment.id });

    const downloadResponse = await downloadAttachment(
      await requestAs(ctx.alice, `/api/attachments/${attachment.id}`),
      paramsFor(attachment.id),
    );
    expect(downloadResponse.status).toBe(200);
    expect(downloadResponse.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await downloadResponse.arrayBuffer())).toEqual(bytes);

    const otherUser = await downloadAttachment(
      await requestAs(ctx.bob, `/api/attachments/${attachment.id}`),
      paramsFor(attachment.id),
    );
    expect(otherUser.status).toBe(404);
  });

  it("supports attachment-only messages and inlines text documents", async () => {
    const ctx = await createTestContext({ reply: "Summary ready." });
    const text = "name,total\nAlice,42\n";
    const uploadResponse = await uploadAttachment(
      await uploadRequest(ctx.alice, new File([text], "report.csv", { type: "text/csv" })),
    );
    const { attachment } = await uploadResponse.json();

    const chatResponse = await chat(
      await jsonRequest(ctx.alice, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "",
        attachment_ids: [attachment.id],
      }),
    );
    expect(chatResponse.status).toBe(200);
    const events = await readSse(chatResponse);
    const conversationId = events.find((event) => event.type === "done")?.conversation_id as string;
    expect(conversationId).toBeTruthy();

    const modelContent = ctx.gateway.calls[0]?.messages.at(-1)?.content;
    const textPart = (modelContent as Array<{ type: string; text?: string }>).find(
      (part) => part.type === "text" && part.text?.includes("Attached file: report.csv"),
    );
    expect(textPart?.text).toContain("Alice,42");

    const conversation = await ctx.store.getConversation(ctx.alice.org_id, conversationId);
    expect(conversation?.title).toBe("report.csv");
  });

  it("rejects unsupported and oversized files", async () => {
    const ctx = await createTestContext();
    const unsupported = await uploadAttachment(
      await uploadRequest(
        ctx.alice,
        new File([new Uint8Array([1, 2, 3])], "program.exe", {
          type: "application/octet-stream",
        }),
      ),
    );
    expect(unsupported.status).toBe(400);
    expect((await unsupported.json()).error.code).toBe("attachment_type_unsupported");

    const oversized = await uploadAttachment(
      await uploadRequest(
        ctx.alice,
        new File([new Uint8Array(3_500_001)], "huge.txt", { type: "text/plain" }),
      ),
    );
    expect(oversized.status).toBe(400);
    expect((await oversized.json()).error.code).toBe("attachment_too_large");
  });

  it("does not let a user attach someone else's upload", async () => {
    const ctx = await createTestContext();
    const uploadResponse = await uploadAttachment(
      await uploadRequest(ctx.alice, new File(["secret"], "secret.txt", { type: "text/plain" })),
    );
    const { attachment } = await uploadResponse.json();

    const response = await chat(
      await jsonRequest(ctx.bob, "/api/chat", {
        model_id: "amazon/nova-pro",
        message: "Use that file",
        attachment_ids: [attachment.id],
      }),
    );
    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("not_found");
  });

  it("serves text attachments as downloads rather than inline HTML", async () => {
    const ctx = await createTestContext();
    const uploadResponse = await uploadAttachment(
      await uploadRequest(
        ctx.alice,
        new File(["<script>alert(1)</script>"], "page.html", { type: "text/html" }),
      ),
    );
    const { attachment } = await uploadResponse.json();

    const response = await downloadAttachment(
      await requestAs(ctx.alice, `/api/attachments/${attachment.id}`),
      paramsFor(attachment.id),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("content-disposition")).toContain("attachment;");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });
});
