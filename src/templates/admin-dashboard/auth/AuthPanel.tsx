import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Hexagon,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import type { AuthFormValues, AuthMode, AuthPanelProps } from '../types';

interface FieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MODE_COPY: Record<
  AuthMode,
  { heading: string; subtitle: string; submitLabel: string; loadingLabel: string }
> = {
  'sign-in': {
    heading: 'Sign in to your workspace',
    subtitle: 'Enter your work credentials to access analytics and billing.',
    submitLabel: 'Sign in',
    loadingLabel: 'Signing in…',
  },
  'sign-up': {
    heading: 'Create your workspace account',
    subtitle: 'Set up admin access for your team operations console.',
    submitLabel: 'Create account',
    loadingLabel: 'Creating account…',
  },
  reset: {
    heading: 'Reset your password',
    subtitle: 'Enter your work email and we will send a recovery link.',
    submitLabel: 'Send reset link',
    loadingLabel: 'Sending reset link…',
  },
};

export function AuthPanel({
  brandName,
  workspaceLabel,
  initialMode = 'sign-in',
  defaultEmail = '',
  loading = false,
  errorMessage = null,
  successMessage = null,
  onSubmit,
  onModeChange,
  onBackToDashboard,
}: AuthPanelProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);

  const fullNameId = useId();
  const fullNameErrorId = useId();
  const emailId = useId();
  const emailErrorId = useId();
  const passwordId = useId();
  const passwordHintId = useId();
  const passwordErrorId = useId();
  const confirmPasswordId = useId();
  const confirmPasswordErrorId = useId();
  const rememberMeId = useId();

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const isSubmitting = Boolean(loading || submitting);
  const activeError = errorMessage ?? localError;
  const activeSuccess = successMessage ?? localSuccess;
  const copy = MODE_COPY[mode];

  const switchMode = (nextMode: AuthMode) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setMode(nextMode);
    setErrors({});
    setLocalError(null);
    setLocalSuccess(null);
    setSubmitting(false);
    setShowPassword(false);
    setShowConfirmPassword(false);
    onModeChange?.(nextMode);
  };

  const clearFieldError = (field: keyof FieldErrors) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    const trimmedEmail = email.trim();

    if (mode === 'sign-up' && fullName.trim().length === 0) {
      next.fullName = 'Please enter your full name.';
    }

    if (!trimmedEmail) {
      next.email = 'Please enter your work email.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      next.email = 'Enter a valid email address (e.g. name@company.com).';
    }

    if (mode !== 'reset') {
      if (!password) {
        next.password = 'Please enter your password.';
      } else if (password.length < 8) {
        next.password = 'Password must be at least 8 characters.';
      }
    }

    if (mode === 'sign-up') {
      if (!confirmPassword) {
        next.confirmPassword = 'Please confirm your password.';
      } else if (confirmPassword !== password) {
        next.confirmPassword = 'Passwords do not match.';
      }
    }

    return next;
  };

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    setLocalError(null);
    setLocalSuccess(null);

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    const trimmedEmail = email.trim();
    const values: AuthFormValues = {
      mode,
      email: trimmedEmail,
      password: mode === 'reset' ? '' : password,
      ...(mode === 'sign-up' ? { fullName: fullName.trim() } : {}),
      ...(mode === 'sign-in' ? { rememberMe } : {}),
    };

    if (onSubmit) {
      setSubmitting(true);
      try {
        await onSubmit(values);
      } catch (err) {
        setLocalError(
          err instanceof Error
            ? err.message
            : 'Unable to complete request. Please try again.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setSubmitting(false);
      if (mode === 'reset') {
        setLocalSuccess(`Reset link sent to ${trimmedEmail}.`);
        return;
      }
      if (onBackToDashboard) {
        onBackToDashboard();
      } else {
        setLocalSuccess(
          mode === 'sign-in'
            ? `Signed in as ${trimmedEmail}.`
            : `Workspace account created for ${trimmedEmail}.`,
        );
      }
    }, 320);
  };

  const passwordDescribedBy = [
    mode === 'sign-up' ? passwordHintId : null,
    errors.password ? passwordErrorId : null,
  ]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div
      data-inspect-label="AuthPanel"
      className="flex min-h-[780px] w-full flex-col items-center justify-center bg-slate-50 px-4 py-10 text-slate-900"
    >
      <div
        data-inspect-label="AuthFormCard"
        className="w-full max-w-md rounded-xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-8"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
                <Hexagon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="truncate text-base font-semibold tracking-tight text-slate-900">
                {brandName}
              </span>
            </div>
            <span className="inline-flex max-w-full items-center truncate rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 ring-1 ring-blue-200/70">
              {workspaceLabel}
            </span>
          </div>

          <div
            role="group"
            aria-label="Authentication mode"
            className="grid grid-cols-2 rounded-lg bg-slate-100 p-1"
          >
            <button
              type="button"
              onClick={() => switchMode('sign-in')}
              aria-pressed={mode === 'sign-in'}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                mode === 'sign-in'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => switchMode('sign-up')}
              aria-pressed={mode === 'sign-up'}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                mode === 'sign-up'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create account
            </button>
          </div>

          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {copy.heading}
            </h1>
            <p className="mt-1 text-sm text-slate-500">{copy.subtitle}</p>
          </div>
        </div>

        {activeError && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
              aria-hidden="true"
            />
            <p className="min-w-0 flex-1">{activeError}</p>
          </div>
        )}

        {activeSuccess && (
          <div
            role="status"
            className="mt-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-700"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <p className="min-w-0 flex-1">{activeSuccess}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          {mode === 'sign-up' && (
            <div>
              <label
                htmlFor={fullNameId}
                className="block text-xs font-semibold text-slate-700"
              >
                Full name
              </label>
              <div className="relative mt-1.5">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  id={fullNameId}
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    clearFieldError('fullName');
                  }}
                  placeholder="Jordan Ellis"
                  aria-invalid={Boolean(errors.fullName)}
                  aria-describedby={errors.fullName ? fullNameErrorId : undefined}
                  className={`h-10 w-full rounded-lg border bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    errors.fullName
                      ? 'border-rose-300 focus:border-rose-500'
                      : 'border-slate-200 focus:border-blue-500'
                  }`}
                />
              </div>
              {errors.fullName && (
                <p id={fullNameErrorId} className="mt-1.5 text-xs text-rose-700">
                  {errors.fullName}
                </p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor={emailId}
              className="block text-xs font-semibold text-slate-700"
            >
              {mode === 'sign-in' ? 'Email' : 'Work email'}
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                id={emailId}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearFieldError('email');
                }}
                placeholder="jordan@meridiancloud.io"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? emailErrorId : undefined}
                className={`h-10 w-full rounded-lg border bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  errors.email
                    ? 'border-rose-300 focus:border-rose-500'
                    : 'border-slate-200 focus:border-blue-500'
                }`}
              />
            </div>
            {errors.email && (
              <p id={emailErrorId} className="mt-1.5 text-xs text-rose-700">
                {errors.email}
              </p>
            )}
          </div>

          {mode !== 'reset' && (
            <div>
              <label
                htmlFor={passwordId}
                className="block text-xs font-semibold text-slate-700"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  id={passwordId}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={
                    mode === 'sign-in' ? 'current-password' : 'new-password'
                  }
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearFieldError('password');
                  }}
                  placeholder="••••••••"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={passwordDescribedBy}
                  className={`h-10 w-full rounded-lg border bg-white pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    errors.password
                      ? 'border-rose-300 focus:border-rose-500'
                      : 'border-slate-200 focus:border-blue-500'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {mode === 'sign-up' && (
                <p id={passwordHintId} className="mt-1.5 text-xs text-slate-500">
                  Use at least 8 characters.
                </p>
              )}
              {errors.password && (
                <p id={passwordErrorId} className="mt-1.5 text-xs text-rose-700">
                  {errors.password}
                </p>
              )}
            </div>
          )}

          {mode === 'sign-up' && (
            <div>
              <label
                htmlFor={confirmPasswordId}
                className="block text-xs font-semibold text-slate-700"
              >
                Confirm password
              </label>
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  id={confirmPasswordId}
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    clearFieldError('confirmPassword');
                  }}
                  placeholder="••••••••"
                  aria-invalid={Boolean(errors.confirmPassword)}
                  aria-describedby={
                    errors.confirmPassword ? confirmPasswordErrorId : undefined
                  }
                  className={`h-10 w-full rounded-lg border bg-white pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    errors.confirmPassword
                      ? 'border-rose-300 focus:border-rose-500'
                      : 'border-slate-200 focus:border-blue-500'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-pressed={showConfirmPassword}
                  aria-label={
                    showConfirmPassword
                      ? 'Hide confirm password'
                      : 'Show confirm password'
                  }
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.confirmPassword && (
                <p
                  id={confirmPasswordErrorId}
                  className="mt-1.5 text-xs text-rose-700"
                >
                  {errors.confirmPassword}
                </p>
              )}
            </div>
          )}

          {mode === 'sign-in' && (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <input
                  id={rememberMeId}
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-2 focus:ring-blue-500"
                />
                <label
                  htmlFor={rememberMeId}
                  className="text-xs font-medium text-slate-600"
                >
                  Remember me
                </label>
              </div>
              <button
                type="button"
                onClick={() => switchMode('reset')}
                className="rounded text-xs font-semibold text-blue-600 transition-colors hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                Forgot password?
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isSubmitting && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            <span>{isSubmitting ? copy.loadingLabel : copy.submitLabel}</span>
          </button>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => switchMode('sign-in')}
              className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to sign in
            </button>
          )}
        </form>

        {onBackToDashboard && (
          <div className="mt-6 border-t border-slate-100 pt-4 text-center">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Return to dashboard
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default AuthPanel;
