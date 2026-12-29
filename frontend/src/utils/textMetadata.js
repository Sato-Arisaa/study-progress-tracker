export function isTextArchived(text) {
  return text?.archived === true;
}

export function normalizeTextName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > 120) throw new Error("教材名は1〜120文字で入力してください");
  return name;
}

export function compareTextNames(a, b) {
  return a.text_name.localeCompare(b.text_name, "ja");
}
