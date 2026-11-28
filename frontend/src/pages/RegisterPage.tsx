import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { AuthSplitLayout, DemoQuickLaunchCard } from "../components/AuthSplitLayout";
import { ApiError } from "../lib/api";
import { getSafeRedirectPath, useDemoLogin, useRegister } from "../lib/auth";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegisterPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const registerMutation = useRegister();
  const demoMutation = useDemoLogin();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
  }>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const safeRedirect = getSafeRedirectPath(location.search);
  const redirectQuerySuffix = location.search ? location.search : "";
  const isBusy = registerMutation.isPending || demoMutation.isPending;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setServerError(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const nextErrors: { fullName?: string; email?: string; password?: string } = {};

    if (trimmedName.length < 2) {
      nextErrors.fullName = "Full name must be at least 2 characters.";
    }

    if (!trimmedEmail) {
      nextErrors.email = "Email address is required.";
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextErrors.email = "Enter a valid email address.";
    }

    if (!password) {
      nextErrors.password = "Password is required.";
    } else if (password.length < 8) {
      nextErrors.password = "Password must be at least 8 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    try {
      await registerMutation.mutateAsync({
        full_name: trimmedName,
        email: trimmedEmail,
        password,
      });
      navigate(safeRedirect, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.detail);
      } else {
        setServerError("Unable to create your account right now. Please try again.");
      }
    }
  };

  const handleLaunchDemo = async () => {
    setServerError(null);
    setFieldErrors({});
    try {
      await demoMutation.mutateAsync();
      navigate(safeRedirect, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.detail);
      } else {
        setServerError("Unable to launch the demo workspace right now.");
      }
    }
  };

  const passwordDescribedBy = fieldErrors.password
    ? "auth-password-hint auth-password-error"
    : "auth-password-hint";

  return (
    <AuthSplitLayout mode="register" redirectQuerySuffix={redirectQuerySuffix}>
      <div className="mt-5">
        <h2 className="text-lg font-bold tracking-tight text-ink">Create your study account</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Organize courses, diagnose weak topics, and track mastery over time.
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 rounded-xl border border-weak-border bg-weak-bg px-3.5 py-2.5 text-xs font-medium text-weak"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <div>
          <label htmlFor="auth-full-name" className="block text-xs font-semibold text-ink">
            Full name
          </label>
          <input
            id="auth-full-name"
            type="text"
            autoComplete="name"
            required
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Aarav Patel"
            aria-invalid={Boolean(fieldErrors.fullName)}
            aria-describedby={fieldErrors.fullName ? "auth-full-name-error" : undefined}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          />
          {fieldErrors.fullName && (
            <p id="auth-full-name-error" className="mt-1 text-xs font-medium text-weak">
              {fieldErrors.fullName}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="auth-email" className="block text-xs font-semibold text-ink">
            Email address
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="student@university.edu"
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "auth-email-error" : undefined}
            className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          />
          {fieldErrors.email && (
            <p id="auth-email-error" className="mt-1 text-xs font-medium text-weak">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="auth-password" className="block text-xs font-semibold text-ink">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={passwordDescribedBy}
              className="w-full rounded-xl border border-border bg-surface py-2.5 pr-10 pl-3.5 text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-1.5 my-auto flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          <p id="auth-password-hint" className="mt-1 text-[11px] text-ink-subtle">
            Minimum 8 characters.
          </p>
          {fieldErrors.password && (
            <p id="auth-password-error" className="mt-1 text-xs font-medium text-weak">
              {fieldErrors.password}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isBusy}
          aria-busy={registerMutation.isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
        >
          {registerMutation.isPending && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          <span>{registerMutation.isPending ? "Creating account..." : "Create Account"}</span>
        </button>
      </form>

      <DemoQuickLaunchCard
        disabled={isBusy}
        isPending={demoMutation.isPending}
        onLaunchDemo={handleLaunchDemo}
      />
    </AuthSplitLayout>
  );
}
