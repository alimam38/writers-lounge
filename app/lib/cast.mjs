// The cast, read from the writer's storyboard answers. Shared by the website and the
// assistant connector, so both name the same people.

export function person(chunk, role) {
  const text = chunk.trim().replace(/[.]$/, "");
  const m = text.match(/^([^,:–—-]{1,40})\s*[,:–—-]\s*(.+)$/);
  const name = m ? m[1].trim() : text.split(/\s+/).slice(0, 4).join(" ");
  const about = m ? m[2].trim() : text;
  const roleWord = m && role !== "PROTAGONIST" ? m[2].split(/[,.;]/)[0].trim() : "";
  return { name, about, role: role === "PROTAGONIST" ? role : (roleWord.length && roleWord.length <= 40 ? roleWord.toUpperCase() : role) };
}

// The cast, in the writer's own words: the main character first, then everyone named in "cast".
export function castFrom(answers) {
  const list = [];
  if (answers.characters) list.push(person(answers.characters, "PROTAGONIST"));
  (answers.cast || "").split(/[;\n]/).map((c) => c.trim()).filter(Boolean)
    .forEach((c) => list.push(person(c, "SUPPORTING CHARACTER")));
  return list;
}
