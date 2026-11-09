// A pretend sign-in for this preview: the name is kept in this browser only.
const KEY = "storyline-demo-user";

export function getUser() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}
export function signIn(name) {
  const user = { name: (name || "").trim() || "Writer" };
  try { localStorage.setItem(KEY, JSON.stringify(user)); } catch {}
  return user;
}
export function signOut() {
  try { localStorage.removeItem(KEY); } catch {}
}
export function chatHref(idea) {
  return "/create/chat/" + (idea ? "?idea=" + encodeURIComponent(idea) : "");
}
