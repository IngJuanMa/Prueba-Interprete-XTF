export function parseXtf(xtfText) {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xtfText, "application/xml");

  const error = xmlDoc.getElementsByTagName("parsererror")[0];
  if (error) throw new Error("Error al parsear XML: " + error.textContent);

  const result = new Map();
  const data = xmlDoc.getElementsByTagName("DATASECTION")[0];
  if (!data) throw new Error("El archivo no contiene una sección DATASECTION");

  const walker = xmlDoc.createTreeWalker(data, NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode();
  while (node) {
    const el = node;
    if (isRecord(el)) {
      const tag = el.tagName; // Mantiene nombres completos (modelo.tópico.clase)
      if (!result.has(tag)) result.set(tag, []);
      result.get(tag).push(el);
    }
    node = walker.nextNode();
  }

  return result;
}

function isRecord(el) {
  return el && el.hasAttribute && (
    el.hasAttribute("TID") || el.hasAttribute("OID") ||
    el.hasAttribute("tid") || el.hasAttribute("oid")
  );
}
