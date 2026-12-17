import { isIdpConfigured } from "@/lib/config";
import { SparklesIcon } from "@/components/ui/icons";
import "@/styles/auth.css";

export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  access_denied: "Your account is not provisioned or your access has been revoked.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const configured = isIdpConfigured();
  const errorMessage = params.error ? ERROR_MESSAGES[params.error] : undefined;

  return (
    <main className="auth-shell">
      <div className="auth-decoration" aria-hidden="true" />
      <section className="auth-card" aria-labelledby="sign-in-title">
        <span className="auth-mark" aria-hidden="true">
          <SparklesIcon />
        </span>
        <p className="auth-eyebrow">Secure enterprise workspace</p>
        <h1 id="sign-in-title">Welcome back</h1>
        <p className="auth-description">
          Sign in with your organization&apos;s work credentials. No separate password is needed.
        </p>
        {errorMessage ? (
          <p role="alert" className="auth-error">
            {errorMessage}
          </p>
        ) : null}
        {configured ? (
          <a className="auth-button" href="/authorize">
            Continue with organization sign-in
          </a>
        ) : (
          <p role="status" className="auth-configuration-note">
            Identity provider is not configured. Set the IDP_* environment variables to enable
            sign-in.
          </p>
        )}
        <p className="auth-assurance">
          Protected by your organization&apos;s identity provider
        </p>
      </section>
    </main>
  );
}