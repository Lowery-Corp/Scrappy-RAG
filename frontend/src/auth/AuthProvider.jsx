import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { SESSION_EXPIRED_EVENT, api, notifySessionExpired } from "../services/api";

import { loginUser, registerUser, logoutUser } from "../services/AuthService";
import { getCurrentUser } from "../services/User";

const AuthContext = createContext(null);

const SESSION_EXPIRATION_IGNORED_PATHS = [
  "/api/v1/auth/login",
  "/api/v1/auth/logout",
  "/api/v1/auth/me",
  "/api/v1/auth/register",
];

const shouldHandleSessionExpiration = (error) => {
  if (error?.response?.status !== 401) {
    return false;
  }

  const requestUrl = error?.config?.url ?? "";
  return !SESSION_EXPIRATION_IGNORED_PATHS.some((path) =>
    requestUrl.includes(path)
  );
};

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const login = async ({ username, password }) => {
    try {
      setAuthError(null);

      const user_data = await loginUser( username, password);
      if (user_data.username) {
        setUser(user_data);
        const from = location.state?.from;
        const requestedPath = from?.pathname;
        const destination = typeof requestedPath === "string" &&
          requestedPath.startsWith("/") && !requestedPath.startsWith("//") &&
          !requestedPath.startsWith("/user/")
          ? `${requestedPath}${from.search || ""}${from.hash || ""}`
          : "/about";
        navigate(destination, { replace: true });
        return { ok: true };
      }

      const message = "Login failed";
      setAuthError(message);
      return { ok: false, error: message };
    } catch (error) {
      const message =
        error?.response?.data?.detail ||
        error?.response?.data?.message ||
        "Login failed";

      setAuthError(message);
      setUser(null);

      return {
        ok: false,
        error: message,
      };
    }
  };

  const logout = async () => {
    try {
      await logoutUser();
      setUser(null);
      setAuthError(null);
      return { ok: true };
    } catch {
      return { ok: false, error: "Could not sign out. Please try again." };
    }
  };

  const createUser = async ({ username, password }) => {
    try {
      setAuthError(null);

      const response = await registerUser(username, password);

      if (response.ok === true) {
        const loginResult = await login({ username, password });

        if (!loginResult.ok) {
          const message = "Account created, but automatic sign-in failed. Please sign in.";
          setAuthError(message);
          return { ok: false, error: message };
        }

        return { ok: true };
      }

      const message = response.message || "User creation failed";
      setAuthError(message);
      return { ok: false, error: message };
    } catch (error) {
      const message =
        error?.response?.data?.detail ||
        error?.response?.data?.message ||
        "User creation failed";

      setAuthError(message);

      return {
        ok: false,
        error: message,
      };
    }
  };

  const hasPermission = (permission) => {
    if (!user) return false;
    return (user.permissions || []).includes(permission);
  };

  const handleSessionExpired = useCallback(() => {
    setUser(null);
    setAuthError("Your session has expired. Please log in again.");

    if (!location.pathname.startsWith("/user/login")) {
      navigate("/user/login", {
        replace: true,
        state: { from: location },
      });
    }
  }, [location, navigate]);

  useEffect(() => {
    const interceptorId = api.interceptors.response.use(
      (response) => response,
      (error) => {
        if (shouldHandleSessionExpiration(error)) {
          notifySessionExpired();
        }

        return Promise.reject(error);
      }
    );

    return () => {
      api.interceptors.response.eject(interceptorId);
    };
  }, []);

  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);

    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    };
  }, [handleSessionExpired]);

  useEffect(() => {
    const loadCurrentUser = async () => {
      try {
        setAuthError(null);

        const response = await getCurrentUser();
        if (response.username) {
          setUser(response);
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    };

    loadCurrentUser();
  }, []);

  const value = {
    user,
    authError,
    login,
    logout,
    createUser,
    hasPermission,
    isAuthenticated: !!user,
    authLoading,
    clearAuthError: () => setAuthError(null),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }

  return context;
}
