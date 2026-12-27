import { useState } from "react";
import { Navigate, Link } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import AuthPageFrame from "../components/auth/AuthPageFrame";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { login, isAuthenticated } = useAuth();

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);
    try {
      const result = await login({ username, password });
      if (!result.ok) {
        setError(result.error || "Login failed");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthPageFrame
      title="Welcome back"
      description="Your files, processing updates, and conversations are ready when you are. Sign in to pick up where you left off."
      formTitle="Sign in to Scrappy"
    >
        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="username"
              className="mb-2 block text-sm font-semibold text-zinc-700 dark:text-cream-muted"
            >
              Username
            </label>
            <input
              id="username"
              type="email"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              className="h-12 w-full rounded-lg border border-cream-line/60 bg-zinc-950 px-4 text-sm text-cream placeholder:text-cream-muted/60 transition focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10"
              placeholder="Enter your username"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-2 block text-sm font-semibold text-zinc-700 dark:text-cream-muted"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="h-12 w-full rounded-lg border border-cream-line/60 bg-zinc-950 px-4 text-sm text-cream placeholder:text-cream-muted/60 transition focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10"
              placeholder="Enter your password"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="h-12 w-full rounded-lg bg-orange-700 px-4 text-sm font-semibold text-white transition hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <div className="mt-7 border-t border-cream-line/40 pt-6 text-center">
          <p className="text-sm text-zinc-500 dark:text-cream-muted/80">
            Don't have an account?{" "}
            <Link
              to="/user/create"
              className="font-semibold text-orange-600 transition hover:text-orange-700 dark:text-orange-300 dark:hover:text-orange-200"
            >
              Create one here
            </Link>
          </p>
        </div>
    </AuthPageFrame>
  );
}
