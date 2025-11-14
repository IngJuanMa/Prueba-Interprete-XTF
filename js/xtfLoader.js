export async function loadXtfFromCloudflare(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('No se pudo obtener el archivo XTF (' + res.status + ')');
  return await res.text();
}
