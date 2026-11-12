"use client";

/* Story bible editor (A4). Fully controlled: it keeps no state of its own and never mutates
   `entries`. Every edit, add and remove calls onChange with a new array, and the parent
   persists it. onReseed runs only when the writer clicks "Seed from storyboard". */

export function StoryBible({ entries, onChange, onReseed }) {
  const list = Array.isArray(entries) ? entries : [];

  // Entries are addressed by position, not by id, and the React key includes the position too.
  // The storyboard seed builds ids from names, so a name listed twice gives two entries one id,
  // and an id lookup would then edit or remove both cards.
  const edit = (index, field, value) =>
    onChange(list.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  const remove = (index) => onChange(list.filter((_, i) => i !== index));
  const add = () =>
    onChange([...list, { id: "b" + Date.now() + "-" + list.length, name: "", aka: "", note: "" }]);
  // Reseeding replaces the whole bible, so once there is something to lose it asks first.
  const reseed = () => {
    if (list.length > 0 && !window.confirm("Replace the bible with entries from your storyboard?")) return;
    onReseed();
  };

  return (
    <div className="bible">
      <p className="bible-intro">
        Your story bible is the canon the review checks names against. A draft name that drifts from an entry here becomes a correction.
      </p>

      {list.length === 0 ? (
        <p className="bible-empty">No canon yet. Add a character or seed from your storyboard.</p>
      ) : (
        <ul className="bible-list" aria-label="Story bible entries">
          {list.map((entry, index) => (
            <li key={entry.id + ":" + index} className="bible-entry">
              {/* Each label wraps its control, so the pairing never depends on unique DOM ids. */}
              <label className="bible-field">
                <span>Character or place</span>
                <input
                  type="text"
                  className="bible-name"
                  placeholder="Character or place"
                  value={entry.name ?? ""}
                  onChange={(e) => edit(index, "name", e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="bible-field">
                <span>Also spelled</span>
                <input
                  type="text"
                  className="bible-aka"
                  placeholder="Also spelled (optional), comma-separated"
                  value={entry.aka ?? ""}
                  onChange={(e) => edit(index, "aka", e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="bible-field">
                <span>Note</span>
                <textarea
                  className="bible-note"
                  rows={2}
                  placeholder="A note on who or what this is (optional)"
                  value={entry.note ?? ""}
                  onChange={(e) => edit(index, "note", e.target.value)}
                />
              </label>
              <button
                type="button"
                className="bible-remove"
                aria-label={"Remove " + ((entry.name || "").trim() || "this entry")}
                onClick={() => remove(index)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="bible-actions">
        <button type="button" className="bible-add" onClick={add}>Add character</button>
        <button type="button" className="bible-reseed" onClick={reseed}>Seed from storyboard</button>
      </div>
    </div>
  );
}
