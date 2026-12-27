import { useState } from "react";
import { Link, NavLink, Navigate, Route, Routes } from "react-router";
import { useAuth } from "./auth/AuthProvider";
import ProtectedRoute from "./components/ProtectedRoute";
import UserLayout from "./layouts/UserLayout";
import AuthLayout from "./layouts/AuthLayout";
import Login from "./pages/Login";
import CreateUser from "./pages/CreateUser";
import Admin from "./pages/Admin";
import About from "./pages/About";
import FileStore from "./pages/FileStore";
import Unauthorized from "./pages/Unauthorized";
import DocumentChat from "./pages/DocumentChat";

export default function App() {
  const { user, logout, isAuthenticated, authLoading } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const handleLogout = async () => {
    const result = await logout();
    setLogoutError(result.ok ? "" : result.error);
  };

  const navItems = isAuthenticated
    ? [
        { to: "/about", label: "About" },
        { to: "/store", label: "File Store" },
        { to: "/chat/new", label: "Document Chat" },
        ...(user?.permissions?.includes("read:admin")
          ? [{ to: "/auth/admin", label: "Admin" }]
          : []),
      ]
    : [{ to: "/about", label: "About" }];

  const closeMobileMenu = () => setMobileMenuOpen(false);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-sm text-cream-muted">
        <div className="flex items-center gap-3 rounded-full border border-cream-line/40 bg-zinc-900 px-4 py-2 shadow-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-orange-500" />
          Loading your workspace…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-cream">
      <nav className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 shadow-[0_1px_12px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:border-cream-line/40 dark:bg-zinc-950/95">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
          <div className="flex h-[4.25rem] items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-8">
              <Link
                to={isAuthenticated ? "/" : "/user/login"}
                onClick={closeMobileMenu}
                className="flex shrink-0 items-center gap-2.5 text-lg font-bold tracking-tight text-zinc-950 dark:text-cream"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500 text-sm font-black text-zinc-950 shadow-sm shadow-orange-500/20">
                  S
                </span>
                Scrappy
              </Link>

              <div className="hidden min-w-0 items-center gap-1 md:flex">
                {navItems.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `rounded-lg px-3 py-2 text-sm font-medium transition ${
                        isActive
                          ? "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300"
                          : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-cream-muted dark:hover:bg-zinc-800 dark:hover:text-cream"
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isAuthenticated ? (
                <>
                  <Link
                    to="/"
                    className="hidden rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm font-medium text-zinc-700 transition hover:border-orange-200 hover:text-orange-700 sm:inline-flex dark:border-zinc-700 dark:bg-zinc-900 dark:text-cream-muted dark:hover:border-orange-500/50 dark:hover:text-orange-300"
                  >
                    {user?.username}
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-zinc-500 transition hover:bg-rose-50 hover:text-rose-600 sm:inline-flex dark:text-cream-muted dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <Link
                  to="/user/login"
                  className="hidden rounded-lg bg-orange-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-800 sm:inline-flex"
                >
                  Sign in
                </Link>
              )}
              <button
                type="button"
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-navigation"
                aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
                onClick={() => setMobileMenuOpen((open) => !open)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition hover:bg-zinc-100 md:hidden dark:border-zinc-700 dark:text-cream-muted dark:hover:bg-zinc-800"
              >
                <span className="text-lg">{mobileMenuOpen ? "×" : "☰"}</span>
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div id="mobile-navigation" className="border-t border-zinc-100 py-3 md:hidden dark:border-zinc-800">
              <div className="grid gap-1">
                {navItems.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={closeMobileMenu}
                    className={({ isActive }) =>
                      `rounded-lg px-3 py-2.5 text-sm font-medium ${
                        isActive
                          ? "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300"
                          : "text-zinc-600 hover:bg-zinc-100 dark:text-cream-muted dark:hover:bg-zinc-800"
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
                {isAuthenticated ? (
                  <button
                    onClick={() => {
                      closeMobileMenu();
                      handleLogout();
                    }}
                    className="mt-1 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                  >
                    Sign out
                  </button>
                ) : (
                  <Link
                    to="/user/login"
                    onClick={closeMobileMenu}
                    className="mt-1 rounded-lg bg-orange-700 px-3 py-2.5 text-sm font-semibold text-white"
                  >
                    Sign in
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </nav>

      {logoutError && (
        <div role="alert" className="mx-auto max-w-7xl px-5 py-2 text-sm text-rose-700 dark:text-rose-300 sm:px-8 lg:px-10">
          {logoutError}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        <Routes>
          <Route path="user" element={<UserLayout />}>
            <Route path="login" element={<Login />} />
            <Route path="create" element={<CreateUser />} />
          </Route>

          <Route path="auth" element={<AuthLayout />}>
            <Route element={<ProtectedRoute requiredPermission="read:admin" />}>
              <Route path="admin" element={<Admin />} />
            </Route>
          </Route>

          <Route path="unauthorized" element={<Unauthorized />} />
          <Route path="about" element={<About />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<About />} />
            <Route path="/home" element={<About />} />
            <Route path="/store" element={<FileStore />} />
            <Route path="/chat/:conversationId?" element={<DocumentChat />} />
          </Route>

          <Route path="*" element={<Navigate to="/about" replace />} />
        </Routes>
      </main>
    </div>
  );
}
