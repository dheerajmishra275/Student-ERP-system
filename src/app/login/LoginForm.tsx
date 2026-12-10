"use client";

import { useActionState, useState } from "react";

export interface LoginState {
  error?: string;
  username?: string;
}

interface LoginFormProps {
  loginAction: (
    prevState: LoginState,
    formData: FormData
  ) => Promise<LoginState>;
  schemaReady: boolean;
}

export default function LoginForm({ loginAction, schemaReady }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(loginAction, {});
  const [showPassword, setShowPassword] = useState(false);

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-heading">
        <div className="text-center mb-4">
          <div className="stat-icon bg-primary-subtle text-primary mx-auto mb-3">
            <i className="bi bi-mortarboard-fill" aria-hidden="true" />
          </div>
          <h1 id="login-heading" className="h4 fw-bold mb-1">
            School ERP Admin Login
          </h1>
          <p className="text-muted small mb-0">
            Sign in to manage students, teachers, attendance, fees &amp; exams
          </p>
        </div>

        {!schemaReady && (
          <div className="alert alert-warning py-2 small" role="alert">
            Supabase tables are not created yet. Run <code>supabase_schema.sql</code>{" "}
            in Supabase SQL Editor and refresh.
          </div>
        )}

        {state.error && (
          <div className="alert alert-danger py-2 small" role="alert">
            {state.error}
          </div>
        )}

        <form
          action={formAction}
          className="erp-validated-form"
          aria-labelledby="login-heading"
        >
          <div className="mb-3">
            <label htmlFor="username" className="form-label">
              Username <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              type="text"
              className="form-control"
              id="username"
              name="username"
              defaultValue={state.username || ""}
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              required
            />
          </div>

          <div className="mb-4">
            <label htmlFor="password" className="form-label">
              Password <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <div className="input-group">
              <input
                type={showPassword ? "text" : "password"}
                className="form-control"
                id="password"
                name="password"
                autoComplete="current-password"
                enterKeyHint="done"
                required
              />
              <button
                className="btn btn-outline-secondary"
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                <i
                  className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending || !schemaReady}
            className="btn btn-primary w-100 py-2 fw-semibold"
          >
            <i className="bi bi-box-arrow-in-right me-1" aria-hidden="true" />
            {isPending ? "Signing In..." : "Sign In"}
          </button>
        </form>

        <div className="mt-4 p-3 rounded bg-light border small text-muted">
          <div className="fw-semibold text-dark mb-1">
            <i className="bi bi-info-circle me-1" aria-hidden="true" />
            Demo Credentials (Local Demonstration Only)
          </div>
          <div>
            Username: <code>admin</code> &nbsp;|&nbsp; Password:{" "}
            <code>admin123</code>
          </div>
        </div>
      </section>
    </main>
  );
}
