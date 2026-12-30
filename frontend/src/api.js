export async function api(path, method = "GET", data) {
  const csrf = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1];
  const upload = data instanceof FormData;
  const response = await fetch("/api/" + path, {
    method,
    headers: { ...(upload ? {} : { "Content-Type": "application/json" }), "X-CSRFToken": csrf || "" },
    body: upload ? data : JSON.stringify(data),
  }).catch(() => {
    throw new Error("Connection failed. Check your network and try again.");
  });
  if (response.status === 204) return;
  const body = await response.json().catch(() => null);
  if (response.status === 401) {
    const next = location.pathname.startsWith("/creator") ? "creator" : "dashboard";
    location.assign("/signin?error=expired&next=" + next);
    throw new Error("Please sign in again.");
  }
  if (response.status === 429) throw new Error("Too many requests. Wait a minute and try again.");
  if (!response.ok) {
    const [field, message] = Object.entries(body || {})[0] || [];
    const prefix = field && !["detail", "non_field_errors"].includes(field) ? field + " — " : "";
    throw new Error(message ? prefix + message : "Something went wrong. Please try again.");
  }
  return body;
}
