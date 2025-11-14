export function formatLabel(id) {
  const parts = id.split('.');
  return parts[parts.length - 1] || id;
}
