"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BrandConfiguration } from "@/server/models/brand-configuration";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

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
      <div className="admin-section-heading">
        <div>
          <h2 id="brand-heading">White-label branding</h2>
          <p>Customize the workspace identity while retaining accessible contrast.</p>
        </div>
        <Badge>Tenant theme</Badge>
      </div>
      <form className="brand-form" onSubmit={save}>
        <label className="brand-field">
          <span>Workspace name</span>
          <input
            type="text"
            value={workspaceName}
            maxLength={80}
            onChange={(event) => setWorkspaceName(event.target.value)}
          />
        </label>

        <fieldset className="brand-colors">
          <legend>Theme colors</legend>
          <label>
            <span>Primary</span>
            <span className="color-input-wrap">
              <input type="color" value={primary} onChange={(e) => setPrimary(e.target.value)} />
              <code>{primary}</code>
            </span>
          </label>
          <label>
            <span>Background</span>
            <span className="color-input-wrap">
              <input
                type="color"
                value={background}
                onChange={(e) => setBackground(e.target.value)}
              />
              <code>{background}</code>
            </span>
          </label>
          <label>
            <span>Text</span>
            <span className="color-input-wrap">
              <input type="color" value={text} onChange={(e) => setText(e.target.value)} />
              <code>{text}</code>
            </span>
          </label>
          <label>
            <span>Accent</span>
            <span className="color-input-wrap">
              <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} />
              <code>{accent}</code>
            </span>
          </label>
        </fieldset>

        <label className="brand-field">
          <span>Logo</span>
          <span className="brand-field-help">PNG, JPEG, SVG, or WebP. Stored in your S3 bucket.</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            onChange={(event) => setLogo(event.target.files?.[0] ?? null)}
          />
        </label>

        <div className="brand-form-actions">
          <Button type="submit" loading={saving} loadingLabel="Saving…">
            Save branding
          </Button>
          {status ? <p role="status">{status}</p> : null}
        </div>
        {error ? (
          <p role="alert" className="admin-error">
            {error}
          </p>
        ) : null}
      </form>
    </section>
  );
}