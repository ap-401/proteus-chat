import { describe, expect, it } from "vitest";
import {
  attachmentKindFor,
  formatAttachmentSize,
  sanitizeAttachmentName,
} from "@/server/models/attachment";

describe("attachment validation", () => {
  it("recognizes supported image and text types", () => {
    expect(attachmentKindFor("image/png", "image.png")).toBe("image");
    expect(attachmentKindFor("text/plain", "notes.txt")).toBe("text");
    expect(attachmentKindFor("application/octet-stream", "script.ts")).toBe("text");
    expect(attachmentKindFor("application/pdf", "document.pdf")).toBeNull();
    expect(attachmentKindFor("application/octet-stream", "program.exe")).toBeNull();
  });

  it("sanitizes file names and formats sizes", () => {
    expect(sanitizeAttachmentName("../../secret.txt")).toBe("secret.txt");
    expect(sanitizeAttachmentName("C:\\fakepath\\report.csv")).toBe("report.csv");
    expect(sanitizeAttachmentName("")).toBe("attachment");
    expect(formatAttachmentSize(512)).toBe("512 B");
    expect(formatAttachmentSize(2048)).toBe("2.0 KB");
    expect(formatAttachmentSize(3_500_000)).toBe("3.3 MB");
  });
});
