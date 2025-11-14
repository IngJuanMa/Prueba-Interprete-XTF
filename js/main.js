import { loadXtfFromCloudflare } from './xtfLoader.js';
import { parseXtf } from './xtfParser.js';
import { renderViewer } from './uiRenderer.js';
import { findPredioRelations } from './searchEngine.js';

const statusBadge = document.getElementById('statusBadge');
const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');

// ⚙️ Endpoints
const WORKER_URL = "https://xtf-api2.frontend-arbitrium.workers.dev/";
const FALLBACK_XTF = "https://pub-096ec968a44348b2a9a05179011be175.r2.dev/precargue_neiva_v1.xtf";

let globalMap = null;

// 🚀 Carga inicial (solo si quieres precargar un XTF general, opcional)
window.addEventListener('DOMContentLoaded', async () => {
  statusBadge.textContent = 'Listo. Ingrese un número predial para consultar.';
  statusBadge.className = 'status warn';
});

// 🔍 Buscar un predio (usa el Worker)
searchBtn.addEventListener('click', async () => {
  const numero = searchInput.value.trim();
  if (!numero) {
    alert('Por favor, ingrese un número predial.');
    return;
  }

  statusBadge.textContent = 'Consultando Worker...';
  statusBadge.className = 'status warn';

  try {
    const url = `${WORKER_URL}?numero=${encodeURIComponent(numero)}&relaciones=true`;
    const res = await fetch(url);

    if (!res.ok) {
      throw new Error('No se encontró el predio');
    }

    const xtfText = await res.text();

    // Procesar el mini XTF retornado
    processMiniXtf(xtfText, numero);
  } catch (err) {
    console.error(err);
    statusBadge.textContent = '❌ Error: ' + err.message;
    statusBadge.className = 'status warn';
    alert('Error consultando el Worker. Verifique conexión o número predial.');
  }
});

// 🧩 Procesar el XTF retornado por el Worker
function processMiniXtf(xtfText, numero) {
  try {
    statusBadge.textContent = 'Procesando datos recibidos...';

    globalMap = parseXtf(xtfText);

    // ✅ Buscar clases con múltiples registros
    const multipleEntries = [];
    for (const [className, nodes] of globalMap.entries()) {
      if (nodes.length > 1) {
        multipleEntries.push({ className, count: nodes.length, nodes });
      }
    }

    // Si hay varias construcciones u objetos, mostrar listado
    // if (multipleEntries.length > 0) {
    //   renderListPanel(multipleEntries);
    // }

    // Render principal (por defecto, primer registro)
    renderViewer(globalMap);
    statusBadge.textContent = `✅ Predio ${numero} cargado desde Worker`;
    statusBadge.className = 'status ok';
  } catch (err) {
    console.error(err);
    statusBadge.textContent = '❌ Error procesando el XML';
    statusBadge.className = 'status warn';
  }

  document.querySelectorAll('.relation-panel').forEach(el => el.remove());

  // Detectar si hay construcciones y mostrar relaciones
  const construcciones = globalMap.get("Captura_Geo_V1_4.Captura_Geo.CCA_Construccion") || [];
  if (construcciones.length) {
    construcciones.forEach(c => renderConstructionRelations(c, globalMap));
  }

}

// 🧾 Muestra un listado simple de los registros encontrados
function renderListPanel(entries) {
  const container = document.createElement('div');
  container.className = 'list-panel';
  container.style.cssText = `
    background: rgba(255,255,255,0.05);
    border: 1px solid rgba(255,255,255,0.1);
    padding: 10px;
    margin: 10px 0;
    border-radius: 8px;
    color: #e8edf7;
  `;

  const title = document.createElement('h4');
  title.textContent = '📋 Registros encontrados';
  title.style.marginBottom = '8px';
  container.appendChild(title);

  entries.forEach(e => {
    const section = document.createElement('div');
    section.style.marginBottom = '6px';
    const label = document.createElement('div');
    label.textContent = `${e.className.split('.').pop()} (${e.count})`;
    label.style.fontWeight = 'bold';
    section.appendChild(label);

    e.nodes.forEach((node, idx) => {
      const item = document.createElement('div');
      item.textContent = `→ Registro ${idx + 1}`;
      item.style.cursor = 'pointer';
      item.style.padding = '2px 0';
      item.style.marginLeft = '10px';
      item.style.color = '#53e5ff';
      item.addEventListener('click', () => {
        const singleMap = new Map();
        singleMap.set(e.className, [node]);
        renderViewer(singleMap);
      });
      section.appendChild(item);
    });

    container.appendChild(section);
  });

  // Insertar arriba del visor principal
  const mainPanel = document.querySelector('.panel') || document.body;
  mainPanel.prepend(container);
}

// 📋 Panel emergente de registros múltiples (solo al hacer clic)
function showPopupList(entries, className) {
  // Eliminar cualquier popup previo
  document.querySelectorAll('.popup-panel').forEach(el => el.remove());

  const entry = entries.find(e => e.className === className);
  if (!entry) return;

  const panel = document.createElement('div');
  panel.className = 'popup-panel';
  panel.innerHTML = `
    <div class="popup-header">
      <span>📦 ${entry.className.split('.').pop()} (${entry.count})</span>
      <button id="closePopup">✖</button>
    </div>
    <div class="popup-body"></div>
  `;

  const body = panel.querySelector('.popup-body');
  entry.nodes.forEach((node, idx) => {
    const item = document.createElement('div');
    item.textContent = `→ Registro ${idx + 1}`;
    item.className = 'popup-item';
    item.addEventListener('click', () => {
      const singleMap = new Map();
      singleMap.set(entry.className, [node]);
      renderViewer(singleMap);
      panel.remove();
    });
    body.appendChild(item);
  });

  document.body.appendChild(panel);

  // Cerrar panel
  document.getElementById('closePopup').onclick = () => panel.remove();
}



// 🏗️ Mostrar panel con las Unidades de Construcción asociadas a una Construcción
function renderConstructionRelations(construccionNode, globalMap) {
  const construccionTid = construccionNode.getAttribute("TID");
  if (!construccionTid || !globalMap) return;

  // Buscar unidades de construcción relacionadas
  const unidades = [];
  const unidadNodes = globalMap.get("Captura_Geo_V1_4.Captura_Geo.CCA_UnidadConstruccion") || [];
  for (const u of unidadNodes) {
    const ref = u.querySelector("construccion")?.getAttribute("REF");
    if (ref === construccionTid) {
      unidades.push(u);
    }
  }

  if (!unidades.length) return; // sin relaciones

  // Crear panel lateral simple
  const panel = document.createElement("div");
  panel.className = "relation-panel";
  panel.style.cssText = `
    position: absolute;
    right: 15px;
    top: 15px;
    background: rgba(255,255,255,0.05);
    border: 1px solid rgba(255,255,255,0.15);
    padding: 12px;
    border-radius: 8px;
    max-width: 280px;
    color: #e8edf7;
    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
  `;

  const title = document.createElement("div");
  title.textContent = `🏘️ ${unidades.length} unidades asociadas`;
  title.style.fontWeight = "bold";
  title.style.marginBottom = "6px";
  panel.appendChild(title);

  unidades.forEach((u, idx) => {
    const item = document.createElement("div");
    const id = u.querySelector("Identificador")?.textContent || `Unidad ${idx + 1}`;
    item.textContent = `• ${id}`;
    item.style.cursor = "pointer";
    item.style.marginLeft = "6px";
    item.style.color = "#0abddcff";
    item.style.fontSize = "0.9rem";
    item.addEventListener("click", () => {
      // Mostrar solo esta unidad en el visor
      const singleMap = new Map();
      singleMap.set("Captura_Geo_V1_4.Captura_Geo.CCA_UnidadConstruccion", [u]);

      // Agregar sus características si existen
      const caracteristicas = findUnitCharacteristics(u, globalMap);
      if (caracteristicas.length) {
        singleMap.set("Captura_Geo_V1_4.Captura_Geo.CCA_CaracteristicasUnidadConstruccion", caracteristicas);
      }

      renderViewer(singleMap);
    });
    panel.appendChild(item);
  });

  document.body.appendChild(panel);
}

function findUnitCharacteristics(unidadNode, globalMap) {
  const unidadTid = unidadNode.getAttribute("TID");
  const caracteristicas = [];
  const allCaracts = globalMap.get("Captura_Geo_V1_4.Captura_Geo.CCA_CaracteristicasUnidadConstruccion") || [];

  for (const c of allCaracts) {
    const ref = c.querySelector("unidadconstruccion")?.getAttribute("REF");
    if (ref === unidadTid) {
      caracteristicas.push(c);
    }
  }
  return caracteristicas;
}

