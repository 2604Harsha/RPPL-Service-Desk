import axios from "axios";

const defaultApiUrl = import.meta.env.PROD
  ? "https://rppl-service.onrender.com/api"
  : "http://localhost:8000/api/auth/login";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL?.trim() || defaultApiUrl,
});

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem("token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error.response?.status === 401 &&
      sessionStorage.getItem("token")
    ) {
      sessionStorage.clear();

      if (window.location.pathname !== "/login") {
        window.location.replace("/login");
      }
    }

    return Promise.reject(error);
  }
);

export function errorMessage(error) {
  const detail = error.response?.data?.detail;

  if (typeof detail === "string") {
    return detail;
  }

  if (error.request && !error.response) {
    return "Unable to reach the service desk. Please try again.";
  }

  return "Unable to complete the request.";
}

export default api;