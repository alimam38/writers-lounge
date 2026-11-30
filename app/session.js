// A pretend sign-in for this preview: the name is kept in this browser only.
import { KEYS, write, remove } from "./store.js";

const KEY = KEYS.demoUser;

export function getUser() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}
export function signIn(name) {
  const user = { name: (name || "").trim() || "Writer" };
  write(KEY, user);
  return user;
}
export function signOut() {
  remove(KEY);
}
export function chatHref(idea) {
  return "/create/chat/" + (idea ? "?idea=" + encodeURIComponent(idea) : "");
}
