"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BrandConfiguration } from "@/server/models/brand-configuration";

export function BrandEditor({ initialBrand }: { initialBrand: BrandConfiguration }) {
  const router = useRouter();
  const [workspaceName, setWorkspaceName] = useState(initialBrand.workspace_name);
  const [primary, setPrimary] = useState(initialBrand.theme_tokens.primary_color);
  const [background, setBackground] = useState(initialBrand.theme_tokens.background_color);
  const [text, setText] = useState(initialBrand.theme_tokens.text_color);
  const [accent, setAccent] = useState(
    initialBrand.theme_tokens.accent_color ?? initialBrand.theme_tokens.primary_color,
  );
  const [logo, setLogo] = useState<File | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      const form = new FormData();
      form.set("workspace_name", workspaceName);
      form.set(
        "theme_tokens",
        JSON.stringify({
          primary_color: primary,
          background_color: background,
          text_color: text,
          accent_color: accent,
        }),
      );
      if (logo) form.set("logo", logo);
      const response = await fetch("/api/admin/brand", { method: "PUT", body: form });
      const data = (await response.json()) as {
        fallback?: boolean;
        error?: { message?: string };
      };
      if (!response.ok) {
        throw new Error(data.error?.message ?? "Branding could not be saved.");
      }
      setStatus(
        data.fallback
          ? "Branding saved. Incomplete values were replaced with the neutral default."
          : "Branding saved.",
      );
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Branding could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="admin-section" aria-labelledby="brand-heading">
      <h2 id="brand-heading">White-label branding</h2>
      <form className="brand-form" onSubmit={save}>
        <label>
          Workspace name
          <input
            type="text"
            value={workspaceName}
            maxLength={80}
            onChange={(event) => setWorkspaceName(event.target.value)}
          />
        </label>
        <div className="brand-colors">
          <label>
            Primary
            <input type="color" value={primary} onChange={(e) => setPrimary(e.target.value)} />
          </label>
          <label>
            Background
            <input
              type="color"
              value={background}
              onChange={(e) => setBackground(e.target.value)}
            />
          </label>
          <label>
            Text
            <input type="color" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <label>
            Accent
            <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} />
          </label>
        </div>
        <label>
          Logo (stored in the organization&apos;s S3 bucket)
          <input
            type="file"
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            onChange={(event) => setLogo(event.target.files?.[0] ?? null)}
          />
        </label>
        <button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save branding"}
        </button>
        {status ? <p role="status">{status}</p> : null}
        {error ? (
          <p role="alert" className="admin-error">
            {error}
          </p>
        ) : null}
      </form>
    </section>
  );
}