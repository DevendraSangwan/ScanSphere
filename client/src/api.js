export const configuredApiUrl = new URL(import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? `${window.location.protocol}//${window.location.hostname}:5000`
    : window.location.origin));
if (
  ["localhost", "127.0.0.1"].includes(configuredApiUrl.hostname) &&
  !["localhost", "127.0.0.1"].includes(window.location.hostname)
) {
  configuredApiUrl.hostname = window.location.hostname;
}
export const API_URL = configuredApiUrl.origin.replace(/\/+$/, "");

export function getToken() {
  return localStorage.getItem("scansphere_token");
}

export async function api(path, options = {}) {
  const token = getToken();
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

export function saveSession(token, user) {
  localStorage.setItem("scansphere_token", token);
  localStorage.setItem("scansphere_user", JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem("scansphere_token");
  localStorage.removeItem("scansphere_user");
}

export function getUser() {
  try { return JSON.parse(localStorage.getItem("scansphere_user")); }
  catch { return null; }
}