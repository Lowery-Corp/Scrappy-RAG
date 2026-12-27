import { useRef, useState } from "react";
import { Navigate, Link } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import AuthPageFrame from "../components/auth/AuthPageFrame";

export default function CreateUser() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const submittingRef = useRef(false);
  const { createUser, isAuthenticated } = useAuth();

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError("");
    setIsLoading(true);

    try {
      if (password !== confirmPassword) {
        setError("Passwords don't match");
        return;
      }

      if (
        [...password].length < 8 ||
        !/\p{L}/u.test(password) ||
        !/\p{Nd}/u.test(password) ||
        ![..."!@#$%^&*()-_=+[]{}|;:,.<>?/"].some((character) =>
          password.includes(character),
        )
      ) {
        setError(
          "Password must be at least 8 characters and include a letter, number, and special character",
        );
        return;
      }

      const result = await createUser({ username, password });
      if (!result.ok) {
        setError(result.error || "User creation failed");
      }
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  return (
    <AuthPageFrame
      title="Create your account"
      description="Bring your files into one workspace, follow each document as it becomes ready, and ask questions with the right sources."
      formTitle="Join Scrappy"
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
              placeholder="Choose a username"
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
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="h-12 w-full rounded-lg border border-cream-line/60 bg-zinc-950 px-4 text-sm text-cream placeholder:text-cream-muted/60 transition focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10"
              placeholder="Enter your password"
            />
          </div>

          <div>
            <label
              htmlFor="confirmPassword"
              className="mb-2 block text-sm font-semibold text-zinc-700 dark:text-cream-muted"
            >
              Confirm Password
            </label>
            <input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              className="h-12 w-full rounded-lg border border-cream-line/60 bg-zinc-950 px-4 text-sm text-cream placeholder:text-cream-muted/60 transition focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10"
              placeholder="Confirm your password"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="h-12 w-full rounded-lg bg-orange-700 px-4 text-sm font-semibold text-white transition hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? "Creating Account..." : "Create Account"}
          </button>
        </form>

        <div className="mt-7 border-t border-cream-line/40 pt-6 text-center">
          <p className="text-sm text-zinc-500 dark:text-cream-muted/80">
            Already have an account?{" "}
            <Link
              to="/user/login"
              className="font-semibold text-orange-600 transition hover:text-orange-700 dark:text-orange-300 dark:hover:text-orange-200"
            >
              Sign in here
            </Link>
          </p>
        </div>
    </AuthPageFrame>
  );
}
