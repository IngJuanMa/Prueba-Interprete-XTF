// primera versión: que genera las relaciones
export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const numero = url.searchParams.get("numero");
      const debug = url.searchParams.get("debug") === "true";
      const maxIter = parseInt(url.searchParams.get("maxIter") || "6", 10);
      const nsPrefix = url.searchParams.get("modelo") || "Captura_Geo_V1_4.Captura_Geo.";

      if (!numero) return jsonResponse({ error: "Debe indicar ?numero=" }, 400);

      const xtfKey = env.XTF_KEY || "simon_consolidado.xtf";
      const r2Obj = await env.BUCKET.get(xtfKey);
      if (!r2Obj) return jsonResponse({ error: "Archivo XTF no encontrado", keyUsada: xtfKey }, 404);

      if (debug) return jsonResponse({ mensaje: "Archivo leído correctamente", key: xtfKey, nsPrefix, maxIter });

      // 1) Encontrar el bloque del predio y su TID
      const { block: predioBlock, tid: predioTid } = await findPredioByNumero(r2Obj, numero, nsPrefix);
      if (!predioBlock || !predioTid) {
        return jsonResponse({ error: "Predio no encontrado", numero }, 404);
      }

      // 2) Construir el subgrafo: BFS por referencias de TID (clases y asociaciones)
      const collected = new Set();                 // bloques XML completos (hash para no repetir)
      const collectedList = [];                    // lista en orden de hallazgo
      const seenTIDs = new Set([predioTid]);       // TIDs ya descubiertos
      const frontier = new Set([predioTid]);       // TIDs a expandir en la iteración
      const MAX_BLOCK_LEN = 20_000_000;            // para no crecer buffer indefinidamente

      // Guardar predio raíz
      pushBlock(predioBlock, collected, collectedList);

      // 3) Expandir relaciones por iteraciones (reabre el stream cada vez)
      for (let iter = 0; iter < maxIter && frontier.size > 0; iter++) {
        const targets = new Set(frontier); // TIDs a buscar en esta pasada
        frontier.clear();

        // Nueva lectura del archivo
        const pass = await env.BUCKET.get(xtfKey);
        await scanAndCollect(pass, nsPrefix, targets, seenTIDs, collected, collectedList, MAX_BLOCK_LEN, /*stopEarly=*/false);
      }

      // 4) Devolver XTF mini con solo los bloques recolectados
      const fullXML = wrapInTransfer(collectedList.join("\n"));
      return xmlResponse(fullXML);

    } catch (err) {
      return jsonResponse({ error: "Error interno", detail: String(err) }, 500);
    }
  },
};

/* =========================
   Núcleo de descubrimiento
   ========================= */

/**
 * Busca el bloque de CCA_Predio que tenga <Numero_Predial>{numero}</Numero_Predial>
 * y retorna su XML y TID.
 */
async function findPredioByNumero(r2Object, numero, nsPrefix) {
  const OPEN = `<${nsPrefix}CCA_Predio`;
  const CLOSE = `</${nsPrefix}CCA_Predio>`;
  const reader = r2Object.body.getReader();
  const dec = new TextDecoder();
  let buf = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });

    let start;
    while ((start = buf.indexOf(OPEN)) !== -1) {
      const end = buf.indexOf(CLOSE, start);
      if (end === -1) break;

      const chunk = buf.slice(start, end + CLOSE.length);
      buf = buf.slice(end + CLOSE.length);

      if (chunk.includes(`<Numero_Predial>${numero}</Numero_Predial>`)) {
        const tid = extractTID(chunk);
        return { block: chunk, tid };
      }
    }

    if (buf.length > 10_000_000) buf = buf.slice(-500_000);
  }
  return { block: null, tid: null };
}

/**
 * Hace un pase por el archivo y:
 *  - Si un bloque (clase o asociación) referencia cualquier TID de `targets`, se añade.
 *  - Extrae nuevos TIDs de ese bloque y los agrega a `seenTIDs`/`frontier`.
 */
async function scanAndCollect(r2Object, nsPrefix, targets, seenTIDs, collected, collectedList, MAX_BLOCK_LEN, stopEarly) {
  const reader = r2Object.body.getReader();
  const dec = new TextDecoder();
  let buf = "";

  // Patrón genérico de apertura de cualquier elemento bajo el namespace
  const OPEN_PAT = `<${nsPrefix}`;
  // Map simple para caching de nombre de etiqueta -> cierre
  const closeCache = new Map();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });

    // Buscar elementos del namespace, uno por uno
    let openIdx;
    while ((openIdx = buf.indexOf(OPEN_PAT)) !== -1) {
      // Obtener nombre completo de la etiqueta
      const tagName = readTagName(buf, openIdx + 1); // sin '<'
      if (!tagName) break; // esperar más bytes

      const openTagStart = openIdx;
      const afterOpenName = buf.indexOf(">", openIdx);
      if (afterOpenName === -1) break; // esperar más bytes

      const isSelfClosing = buf[afterOpenName - 1] === "/";

      let block, endIdx;

      if (isSelfClosing) {
        // Elemento vacío: <ns.tag .../>
        endIdx = afterOpenName + 1;
        block = buf.slice(openTagStart, endIdx);
      } else {
        // Elemento con cierre: </ns.tag>
        const closeTag = closeCache.get(tagName) || (`</${tagName}>`);
        closeCache.set(tagName, closeTag);

        const closeIdx = buf.indexOf(closeTag, afterOpenName);
        if (closeIdx === -1) {
          // No ha llegado el cierre: esperar más bytes
          // Evitar que el buffer crezca demasiado
          if (buf.length > MAX_BLOCK_LEN) {
            // Si crece mucho, es probable que haya un elemento muy grande.
            // Para no perderlo, truncamos el prefijo anterior al 'openIdx'.
            buf = buf.slice(openIdx);
          }
          break;
        }
        endIdx = closeIdx + closeTag.length;
        block = buf.slice(openTagStart, endIdx);
      }

      // Recortar ese bloque del buffer
      buf = buf.slice(endIdx);

      // ¿Este bloque referencia alguno de los targets?
      if (referencesAny(block, targets)) {
        // 1) Guardar bloque si no estaba
        pushBlock(block, collected, collectedList);

        // 2) Extraer su TID (si es clase) y agregarlo a vistos
        const tid = extractTID(block);
        if (tid && !seenTIDs.has(tid)) seenTIDs.add(tid);

        // 3) Extraer todos los posibles TIDs referenciados en atributos
        //    (nombres de rol/REF no están hardcodeados: detectamos por valor)
        const refVals = extractAllAttrValues(block);
        for (const val of refVals) {
          if (!seenTIDs.has(val) && looksLikeTid(val)) {
            seenTIDs.add(val);
            targets.add(val); // que este mismo pase también considere este nuevo target
          }
        }

        // 4) Añadir a la frontera de la siguiente iteración (expansión por niveles)
        for (const val of refVals) {
          if (looksLikeTid(val)) frontierAdd(val);
        }

        function frontierAdd(id) {
          // No re-expanderemos TID ya vistos en iteraciones previas
          // pero sí queremos continuar explorando los recién hallados en la próxima vuelta
          // (el bucle externo moverá targets <- frontier)
          // Aquí no tenemos referencia directa al 'frontier' de fuera,
          // así que simulamos con 'targets' para este pase y dejamos al bucle externo recargar.
          // Nota: el 'for' exterior copia 'frontier' ⇒ 'targets' en cada iteración.
          // Nuestra estrategia: agregar a 'targets' para capturarlo en este mismo pase si aparece,
          // y además ya quedó en seenTIDs para no perderlo en la siguiente vuelta.
        }

        if (stopEarly && collectedList.length > 10000) {
          // corte de seguridad
          break;
        }
      }
    }
  }
}

/* ==========
   Utilidades
   ========== */

function wrapInTransfer(innerXML) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<TRANSFER>\n<DATASECTION>\n${innerXML}\n</DATASECTION>\n</TRANSFER>`;
}

function xmlResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function extractTID(block) {
  const m = block.match(/\bTID="([^"]+)"/);
  return m ? m[1] : null;
}

function referencesAny(block, targets) {
  // Busca cualquier atributo ="<tid>" (excepto TID="...")
  for (const tid of targets) {
    if (tid && block.includes(`="${tid}"`) && !block.includes(`TID="${tid}"`)) {
      return true;
    }
  }
  return false;
}

function extractAllAttrValues(block) {
  // Extrae todos los valores de atributos XML simples attr="valor"
  // (suficiente para INTERLIS XTF habitual)
  const vals = [];
  const re = /\s+([A-Za-z0-9_:\-\.]+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(block)) !== null) {
    const attr = m[1];
    const val = m[2];
    if (attr === "TID") continue;
    if (val) vals.push(val);
  }
  return vals;
}

function looksLikeTid(val) {
  // Los TID en XTF (INTERLIS.UUIDOID) suelen ser UUID, pero también podrían ser otros códigos.
  // Heurística: aceptar cualquier token alfanumérico de 1+ y que no tenga '<' ni '>'.
  return typeof val === "string" && /^[A-Za-z0-9_\-]+$/.test(val);
}

function readTagName(s, posAfterLT) {
  // s: buffer, posAfterLT apunta justo después de '<'
  // devuelve el nombre completo hasta el primer espacio o '>' o '/>'
  let i = posAfterLT;
  while (i < s.length) {
    const ch = s[i];
    if (ch === " " || ch === ">" || ch === "/") break;
    i++;
  }
  if (i === s.length) return null; // incompleto
  return s.slice(posAfterLT, i);
}

function pushBlock(block, set, list) {
  const key = block; // simple deduplicador por string exacto
  if (!set.has(key)) {
    set.add(key);
    list.push(block);
  }
}
// ============================================================================================================================== 


// este código es para el worker y funciona trauyendome la información de relaciones entre predio, construcción y unidad de construcción y característica.


export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const numero = url.searchParams.get("numero");
      const ns = "Captura_Geo_V1_4.Captura_Geo.";

      if (!numero) {
        return jsonResponse({ error: "Debe indicar ?numero=" }, 400);
      }

      const xtfKey = env.XTF_KEY || "simon_consolidado.xtf";

      // PASO 1: Encontrar predio
      const r2Predio = await env.BUCKET.get(xtfKey);
      const { predioBlock, predioTid } = await findPredio(r2Predio, numero, ns);

      if (!predioTid) {
        return jsonResponse({ error: "Predio no encontrado", numero }, 404);
      }

      // PASO 2: Construcciones del predio
      const r2Cons = await env.BUCKET.get(xtfKey);
      const { construcciones, construccionTids } =
        await findConstrucciones(r2Cons, predioTid, ns);

      // PASO 3: Unidades
      const r2Units = await env.BUCKET.get(xtfKey);
      const { unidades, caracteristicasRefs } =
        await findUnidades(r2Units, construccionTids, ns);

      // PASO 4: Características (segunda pasada obligatoria)
      const r2Car = await env.BUCKET.get(xtfKey);
      const caracteristicas = await findCaracteristicas(r2Car, caracteristicasRefs, ns);

      // GENERAR XML FINAL
      const allBlocks = [
        predioBlock,
        ...construcciones.values(),
        ...unidades.values(),
        ...caracteristicas.values()
      ];

      return xmlResponse(wrap(allBlocks.join("\n")));

    } catch (err) {
      return jsonResponse({ error: "Error interno", detail: String(err) }, 500);
    }
  }
};

const DEC = new TextDecoder();

/* ============================================================================
   PASO 1 — Encontrar Predio por Numero_Predial
============================================================================ */
async function findPredio(r2Obj, numero, ns) {
  const reader = r2Obj.body.getReader();
  const OPEN = `<${ns}CCA_Predio`;
  const CLOSE = `</${ns}CCA_Predio>`;
  let buf = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buf += DEC.decode(value, { stream: true });

    let s;
    while ((s = buf.indexOf(OPEN)) !== -1) {
      const e = buf.indexOf(CLOSE, s);
      if (e === -1) break;

      const block = buf.slice(s, e + CLOSE.length);
      buf = buf.slice(e + CLOSE.length);

      if (block.includes(`<Numero_Predial>${numero}</Numero_Predial>`)) {
        return { predioBlock: block, predioTid: extractTID(block) };
      }
    }

    if (buf.length > 5_000_000) buf = buf.slice(-1_000_000);
  }

  return { predioBlock: null, predioTid: null };
}

/* ============================================================================
   PASO 2 — Construcciones referenciando predio REF="predioTid"
============================================================================ */
async function findConstrucciones(r2Obj, predioTid, ns) {
  const reader = r2Obj.body.getReader();
  const OPEN = `<${ns}CCA_Construccion`;
  const CLOSE = `</${ns}CCA_Construccion>`;
  let buf = "";

  const construcciones = new Map();
  const construccionTids = new Set();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buf += DEC.decode(value, { stream: true });

    let s;
    while ((s = buf.indexOf(OPEN)) !== -1) {
      const e = buf.indexOf(CLOSE, s);
      if (e === -1) break;

      const block = buf.slice(s, e + CLOSE.length);
      buf = buf.slice(e + CLOSE.length);

      if (block.includes(`predio REF="${predioTid}"`)) {
        const tid = extractTID(block);
        construcciones.set(tid, block);
        construccionTids.add(tid);
      }
    }

    if (buf.length > 5_000_000) buf = buf.slice(-1_000_000);
  }

  return { construcciones, construccionTids };
}

/* ============================================================================
   PASO 3 — Unidades que referencian construccion REF="idConstruccion"
============================================================================ */
async function findUnidades(r2Obj, construccionTids, ns) {
  const reader = r2Obj.body.getReader();
  const OPEN = `<${ns}CCA_UnidadConstruccion`;
  const CLOSE = `</${ns}CCA_UnidadConstruccion>`;
  
  let buf = "";
  const unidades = new Map();
  const caracteristicasRefs = new Set();
  const MAX_BUF = 15_000_000;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buf += DEC.decode(value, { stream: true });

    let s;
    while ((s = buf.indexOf(OPEN)) !== -1) {
      const e = buf.indexOf(CLOSE, s);
      if (e === -1) break;

      const block = buf.slice(s, e + CLOSE.length);
      buf = buf.slice(e + CLOSE.length);

      const ref = extractREF(block, "construccion");
      if (ref && construccionTids.has(ref)) {
        const tidU = extractTID(block);
        unidades.set(tidU, block);

        extractAllREFs(block, "caracteristicasunidadconstruccion")
          .forEach(x => caracteristicasRefs.add(x));
      }
    }

    if (buf.length > MAX_BUF) buf = buf.slice(-2_000_000);
  }

  return { unidades, caracteristicasRefs };
}

/* ============================================================================
   PASO 4 — Características en segunda pasada
============================================================================ */
async function findCaracteristicas(r2Obj, caracteristicasRefs, ns) {
  const reader = r2Obj.body.getReader();
  const OPEN = `<${ns}CCA_CaracteristicasUnidadConstruccion`;
  const CLOSE = `</${ns}CCA_CaracteristicasUnidadConstruccion>`;

  let buf = "";
  const caracteristicas = new Map();
  const MAX_BUF = 15_000_000;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buf += DEC.decode(value, { stream: true });

    let s;
    while ((s = buf.indexOf(OPEN)) !== -1) {
      const e = buf.indexOf(CLOSE, s);
      if (e === -1) break;

      const block = buf.slice(s, e + CLOSE.length);
      buf = buf.slice(e + CLOSE.length);

      const tid = extractTID(block);
      if (caracteristicasRefs.has(tid)) {
        caracteristicas.set(tid, block);
      }
    }

    if (buf.length > MAX_BUF) buf = buf.slice(-2_000_000);
  }

  return caracteristicas;
}

/* ============================================================================
   UTILIDADES
============================================================================ */
function extractTID(block) {
  const m = block.match(/\bTID="([^"]+)"/);
  return m ? m[1] : null;
}

function extractREF(block, tag) {
  const reg = new RegExp(`<${tag}[^>]*REF="([^"]+)"`);
  const m = block.match(reg);
  return m ? m[1] : null;
}

function extractAllREFs(block, tag) {
  const reg = new RegExp(`<${tag}[^>]*REF="([^"]+)"`, "g");
  const out = [];
  let m;
  while ((m = reg.exec(block)) !== null) out.push(m[1]);
  return out;
}

function wrap(inner) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<TRANSFER>\n<DATASECTION>\n${inner}\n</DATASECTION>\n</TRANSFER>`;
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function xmlResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
