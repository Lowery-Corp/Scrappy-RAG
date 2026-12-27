import { api } from "./api";

export const loginUser = async (username, password) => {
  const response = await api.post("/api/v1/auth/login", { username, password });
  return response.data;
};

export const registerUser = async (username, password) => {
  const response = await api.post("/api/v1/auth/register", { username, password });
  return response.data;
};

export const logoutUser = async () => {
  const response = await api.post("/api/v1/auth/logout");
  return response.data;
};
