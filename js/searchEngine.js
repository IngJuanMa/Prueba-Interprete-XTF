// searchEngine.js
export function findPredioRelations(tid, map) {
  const result = {
    predio: null,
    terreno: [],
    construccion: [],
    unidadConstruccion: [],
    infoPH: [],
  };

  // 1️⃣ Buscar el predio principal
  for (const [className, nodes] of map.entries()) {
    if (className.includes("CCA_Predio")) {
      const match = nodes.find(n => n.getAttribute("TID") === tid);
      if (match) {
        result.predio = match;
        break;
      }
    }
  }

  if (!result.predio) return null;

  // 2️⃣ Buscar todos los elementos que lo referencian (por REF)
  const refId = tid;
  for (const [className, nodes] of map.entries()) {
    nodes.forEach(node => {
      const xml = node.outerHTML;
      if (xml.includes(`REF="${refId}"`)) {
        if (className.includes("CCA_Terreno")) result.terreno.push(node);
        if (className.includes("CCA_Construccion")) result.construccion.push(node);
        if (className.includes("CCA_UnidadConstruccion")) result.unidadConstruccion.push(node);
        if (className.includes("CCA_InformacionPH")) result.infoPH.push(node);
      }
    });
  }

  return result;
}
