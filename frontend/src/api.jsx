import axios from "axios";

const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_URL ||
    "http://localhost:8000/api"
});

api.interceptors.request.use((config) => {

  const token = sessionStorage.getItem("token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(
  response => response,

  error => {

    if (
      error.response?.status === 401 &&
      sessionStorage.getItem("token")
    ) {
      sessionStorage.clear();

      window.location.href = "/login";
    }

    return Promise.reject(error);
  }
);

export function errorMessage(error) {

  const detail = error.response?.data?.detail;

  return typeof detail === "string"
    ? detail
    : "Unable to complete the request.";
}

export default api;