import { loadXtfFromCloudflare } from '../js/xtfLoader.js';
import { parseXtf } from '../js/xtfParser.js';

// 🔥 Nuevo viewer por secciones
import { renderPredio, renderConstrucciones, renderDerechos } from './viewerController.js';

import { findPredioRelations } from '../js/searchEngine.js';

const statusBadge = document.getElementById('statusBadge');
const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');

// ⚙️ Endpoints
const WORKER_URL = "https://xtf-api2.frontend-arbitrium.workers.dev/";
const FALLBACK_XTF = "https://pub-096ec968a44348b2a9a05179011be175.r2.dev/precargue_neiva_v1.xtf";

let globalMap = null;

// 🚀 Carga inicial
window.addEventListener('DOMContentLoaded', () => {
  statusBadge.textContent = 'Ingresa un número predial para consultar.';
  statusBadge.className = 'status warn';
});


// ---------------------------------------------------
// 🔍 Buscar un predio → consultar worker
// ---------------------------------------------------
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

    if (!res.ok) throw new Error('No se encontró el predio');

    const xtfText = await res.text();

    processMiniXtf(xtfText, numero);

  } catch (err) {
    console.error(err);
    statusBadge.textContent = '❌ Error: ' + err.message;
    statusBadge.className = 'status warn';
    alert('Error consultando el Worker.');
  }
});


// ---------------------------------------------------
// 🧩 Procesar el XTF obtenido del Worker
// ---------------------------------------------------
function processMiniXtf(xtfText, numero) {
  try {
    statusBadge.textContent = 'Procesando datos...';

    globalMap = parseXtf(xtfText);
    window.globalMap = globalMap;

    statusBadge.textContent = `✅ Predio ${numero} cargado correctamente`;
    statusBadge.className = 'status ok';

  } catch (err) {
    console.error(err);
    statusBadge.textContent = '❌ Error procesando el XML';
    statusBadge.className = 'status warn';
    return;
  }

  // Quitar paneles previos
  document.querySelectorAll('.relation-panel').forEach(el => el.remove());

  // 🔥 Render por defecto: mostrar el Predio inmediatamente
  const predio = getPredio();
  renderPredio(predio);

  enableSidebarControls(); 
}

// ================================
// 🎛️ Activar botones del sidebar
// ================================

function enableSidebarControls() {
  const predioBtn = document.querySelector('[data-section="predio"]');
  const construccionBtn = document.querySelector('[data-section="construccion"]');
  const derechosBtn = document.querySelector('[data-section="derechos"]');

  predioBtn.onclick = () => {
    renderPredio(getPredio());
    predioBtn.classList.add("active");
    construccionBtn.classList.remove("active");
    derechosBtn.classList.remove("active");
  };

  construccionBtn.onclick = () => {
    renderConstrucciones(getConstrucciones());
    construccionBtn.classList.add("active");
    predioBtn.classList.remove("active");
    derechosBtn.classList.remove("active");
  };

  derechosBtn.onclick = () => {
    renderDerechos(getDerechos());
    derechosBtn.classList.add("active");
    predioBtn.classList.remove("active");
    construccionBtn.classList.remove("active");
  };
}





// ===================================================
// 🔎 ACCESSORS (helpers)
// ===================================================
function getPredio() {
  return (
    globalMap.get("Captura_Geo_V1_4.Captura_Geo.CCA_Predio")?.[0] ||
    null
  );
}

function getConstrucciones() {
  return (
    globalMap.get("Captura_Geo_V1_4.Captura_Geo.CCA_Construccion") ||
    []
  );
}

function getDerechos() {
  return (
    window.globalMap?.get("Captura_Geo_V1_4.Captura_Geo.CCA_Derecho") ||
    window.globalMap?.get("Captura_Geo_V1_4.Captura_Geo.CCA_Derechos") ||
    []
  );
}


function findUnitCharacteristics(unidadNode, globalMap) {
  const unidadTid = unidadNode.getAttribute("TID");
  const allCaracts = globalMap.get("Captura_Geo_V1_4.Captura_Geo.CCA_CaracteristicasUnidadConstruccion") || [];

  return allCaracts.filter(c => {
    const ref = c.querySelector("unidadconstruccion")?.getAttribute("REF");
    return ref === unidadTid;
  });
}
