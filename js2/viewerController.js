// viewerController.js
// Controla el renderizado específico para Predio y Construcciones

// Renderizar la vista del Predio
export function renderPredio(predioNode) {
  const viewer = document.getElementById("viewer");
  const tabs = document.getElementById("tabHeader");
  const content = document.getElementById("tabContent");
  const empty = document.getElementById("dataEmpty");

  tabs.innerHTML = "";
  content.innerHTML = "";

  if (!predioNode) {
    empty.classList.remove("hidden");
    empty.textContent = "No se encontró el predio.";
    return;
  }

  empty.classList.add("hidden");

  const grid = buildFormGrid(predioNode);
  content.appendChild(grid);

  viewer.classList.remove("hidden");
}

// Renderizar lista de construcciones con pestañas
export function renderConstrucciones(nodes) {
  const viewer = document.getElementById("viewer");
  const tabs = document.getElementById("tabHeader");
  const content = document.getElementById("tabContent");
  const empty = document.getElementById("dataEmpty");

  tabs.innerHTML = "";
  content.innerHTML = "";

  if (!nodes.length) {
    empty.classList.remove("hidden");
    empty.textContent = "El predio no tiene construcciones registradas.";
    return;
  }

  empty.classList.add("hidden");

  let activeIndex = 0;

  function drawTabs() {
    tabs.innerHTML = "";
    nodes.forEach((n, i) => {
      const btn = document.createElement("button");
      btn.className = "tab-btn" + (i === activeIndex ? " active" : "");
      btn.textContent = `Construcción ${i + 1}`;

      btn.onclick = () => {
        activeIndex = i;
        drawTabs();
        drawContent();
      };

      tabs.appendChild(btn);
    });
  }

  function drawContent() {
    content.innerHTML = "";

    const currentConstruccion = nodes[activeIndex];
    const construccionTid = currentConstruccion.getAttribute("TID");

    // 1. Buscar unidades relacionadas
    const allUnits =
      window.globalMap?.get(
        "Captura_Geo_V1_4.Captura_Geo.CCA_UnidadConstruccion"
      ) || [];
    const unidades = allUnits.filter((u) => {
      const ref = u.querySelector("construccion")?.getAttribute("REF");
      return ref === construccionTid;
    });

    // 2. Crear contenedor principal con layout tipo 2-columnas:
    //    | listado unidades | grid construccion/unidad |
    const wrapper = document.createElement("div");
    wrapper.style.display = "grid";
    wrapper.style.gridTemplateColumns = "220px 1fr";
    wrapper.style.gap = "20px";

    // ==============================
    // 📌 PANEL LATERAL DE UNIDADES
    // ==============================
    const side = document.createElement("div");
    side.style.textAlign = "center";
    side.style.background = "#f5f7fc";
    side.style.border = "1px solid #dce3f1";
    side.style.borderRadius = "10px";
    side.style.padding = "10px";
    side.style.maxHeight = "480px";
    side.style.overflowY = "auto";

    const title = document.createElement("div");
    title.textContent = "Unidades de Construcción";
    title.style.fontWeight = "600";
    title.style.fontSize = "0.8em";
    title.style.color = "#002F55";
    title.style.marginBottom = "10px";
    side.appendChild(title);

    unidades.forEach((u, idx) => {
      const id =
        u.querySelector("Identificador")?.textContent ||
        `Unidad ${idx + 1}`;

      const item = document.createElement("div");
      item.textContent = id;
      item.style.padding = "0.3em";
      item.style.cursor = "pointer";
      item.style.fontSize = "0.8em";
      item.style.borderRadius = "6px";
      item.style.marginBottom = "6px";
      item.style.background = "#fff";
      item.style.color = "#002F55";
      item.style.border = "1px solid #a3a5a8ff";
      item.style.transition = "all .2s";

      item.onmouseenter = () => (item.style.background = "#eef3ff");
      item.onmouseleave = () => (item.style.background = "#fff");

      item.onclick = () => {
        renderUnidadEnPanel(u, wrapper, side, item);
      };

      side.appendChild(item);
    });

    wrapper.appendChild(side);

    // ==============================
    // 🧱 PANEL PRINCIPAL (CONSTRUCCIÓN por defecto)
    // ==============================
    const grid = buildFormGrid(currentConstruccion);
    wrapper.appendChild(grid);

    content.appendChild(wrapper);

    console.log("GLOBAL MAP VISIBLE:", window.globalMap);
    console.log("UNIDADES DETECTADAS:", allUnits.length);
    console.log("FILTRADAS:", unidades.length);
  }

  drawTabs();
  drawContent();

  viewer.classList.remove("hidden");
}

export function renderDerechos(nodes) {
  const viewer = document.getElementById("viewer");
  const tabs = document.getElementById("tabHeader");
  const content = document.getElementById("tabContent");
  const empty = document.getElementById("dataEmpty");

  tabs.innerHTML = "";
  content.innerHTML = "";

  if (!nodes.length) {
    empty.classList.remove("hidden");
    empty.textContent = "El predio no tiene derechos registrados.";
    return;
  }

  empty.classList.add("hidden");

  let activeIndex = 0;

  // ===============
  // TABS PRINCIPALES (Derecho 1 | Derecho 2 ...)
  // ===============
  function drawTabs() {
    tabs.innerHTML = "";

    nodes.forEach((n, i) => {
      const btn = document.createElement("button");
      btn.className = "tab-btn" + (i === activeIndex ? " active" : "");
      btn.textContent = `Derecho ${i + 1}`;

      btn.onclick = () => {
        activeIndex = i;
        drawTabs();
        drawContent();
      };

      tabs.appendChild(btn);
    });
  }

  // ===============
  // CONTENIDO DEL DERECHO SELECCIONADO
  // ===============
  function drawContent() {
    content.innerHTML = "";

    const derechoNode = nodes[activeIndex];

    const wrapper = document.createElement("div");

    // ---- pestañas internas: Derecho | Interesado ----
    const internalTabs = document.createElement("div");
    internalTabs.style.display = "flex";
    internalTabs.style.gap = "10px";
    internalTabs.style.marginBottom = "15px";

    const internalNames = ["Derecho", "Interesado"];
    let internalActive = 0;
    const internalBtns = [];

    internalNames.forEach((n, i) => {
      const b = document.createElement("button");
      b.className = "tab-btn" + (i === internalActive ? " active" : "");
      b.textContent = n;

      b.onclick = () => {
        internalActive = i;
        updateInternalTabs();
        drawInternalContent();
      };

      internalBtns.push(b);
      internalTabs.appendChild(b);
    });

    wrapper.appendChild(internalTabs);

    const internalContent = document.createElement("div");
    wrapper.appendChild(internalContent);

    function updateInternalTabs() {
      internalBtns.forEach((b, i) => {
        b.classList.toggle("active", i === internalActive);
      });
    }

    // ---------------------------
    // CONTENIDO SEGÚN TAB INTERNO
    // ---------------------------
    function drawInternalContent() {
      internalContent.innerHTML = "";

      // TAB 1 → Información del Derecho
      if (internalActive === 0) {
        // const t = document.createElement("h5");
        // t.textContent = "Información del Derecho";
        // t.style.marginBottom = "15px";
        // internalContent.appendChild(t);

        internalContent.appendChild(buildFormGrid(derechoNode));
        return;
      }

      // TAB 2 → Interesado (propietario)
      if (internalActive === 1) {
        // const t = document.createElement("h5");
        // t.textContent = "Interesado";
        // t.style.marginBottom = "15px";
        // internalContent.appendChild(t);

        // Buscar <interesado REF="">
        const refInteresado = derechoNode
          .querySelector("interesado")
          ?.getAttribute("REF");

        if (!refInteresado) {
          internalContent.textContent = "No se encontró el interesado asociado.";
          return;
        }

        // Buscar nodo del interesado
        const interesados =
          window.globalMap?.get(
            "Captura_Geo_V1_4.Captura_Geo.CCA_Interesado"
          ) || [];

        const interesadoNode = interesados.find(
          (i) => i.getAttribute("TID") === refInteresado
        );

        if (!interesadoNode) {
          internalContent.textContent =
            "No se encontró la información del interesado.";
          return;
        }

        internalContent.appendChild(buildFormGrid(interesadoNode));
      }
    }

    // Render inicial
    updateInternalTabs();
    drawInternalContent();

    content.appendChild(wrapper);
  }

  drawTabs();
  drawContent();

  viewer.classList.remove("hidden");
}


// ==============================
// 🔧 Renderizar detalle de unidad
// ==============================
function renderUnidadEnPanel(unidadNode, wrapper, side, clickedItem) {

  // 1. Resaltar unidad seleccionada
  Array.from(side.children).forEach(el => {
    if (el.tagName === "DIV") {
      el.style.background = "#fff";
      el.style.border = "1px solid #a3a5a8ff";
      el.style.color = "#002F55";
      el.dataset.active = "0";
    }
  });

  clickedItem.style.background = "#003F7F";
  clickedItem.style.border = "1px solid #002F55";
  clickedItem.style.color = "#fff";
  clickedItem.dataset.active = "1";

  // 2. Borrar panel derecho previo
  if (wrapper.children[1]) {
    wrapper.removeChild(wrapper.children[1]);
  }

  // 3. Crear panel derecho nuevo
  const panel = document.createElement("div");

  // =============== TABS INTERNAS ===============
  const tabBar = document.createElement("div");
  tabBar.style.display = "flex";
  tabBar.style.gap = "3px";
  tabBar.style.marginBottom = "8px";

  const tabNames = ["Unidad de construcción", "Características"];
  let activeTab = 0;
  const tabButtons = [];

  tabNames.forEach((name, i) => {
    const tb = document.createElement("button");
    tb.textContent = name;
    tb.className = "tab-btn" + (i === activeTab ? " active" : "");
    tb.onclick = () => {
      activeTab = i;
      updateTabs();
      drawContentTab();
    };
    tabButtons.push(tb);
    tabBar.appendChild(tb);
  });

  panel.appendChild(tabBar);

  const innerContent = document.createElement("div");
  innerContent.className = "unidad-panel-content";
  panel.appendChild(innerContent);

  function updateTabs() {
    tabButtons.forEach((b, i) => {
      b.classList.toggle("active", i === activeTab);
    });
  }

  // =============== CONTENIDO DE CADA TAB ===============
  function drawContentTab() {
    innerContent.innerHTML = "";

    // TAB 1 → Información de la Unidad
    if (activeTab === 0) {

      // const title = document.createElement("h5");
      // title.textContent = `Unidad: ${unidadNode.querySelector("Identificador")?.textContent || "Sin Identificador"}`;
      // title.style.marginBottom = "15px";
      // innerContent.appendChild(title);

      // Resumen
      // const resumen = document.createElement("div");
      // resumen.style.display = "flex";
      // resumen.style.gap = "20px";
      // resumen.style.marginBottom = "20px";

      // resumen.innerHTML = `
      //   <div><b>Área:</b> ${unidadNode.querySelector("Area_Construida")?.textContent || "---"}</div>
      //   <div><b>Altura:</b> ${unidadNode.querySelector("Altura")?.textContent || "---"}</div>
      //   <div><b>Planta:</b> ${unidadNode.querySelector("Tipo_Planta")?.textContent || "---"}</div>
      // `;
      // innerContent.appendChild(resumen);

      innerContent.appendChild(buildFormGrid(unidadNode));
      return;
    }

    // TAB 2 → Características
    if (activeTab === 1) {

      // const title = document.createElement("h5");
      // title.textContent = "Características de la Unidad";
      // title.style.marginBottom = "15px";
      // innerContent.appendChild(title);

      // Obtener REF de la característica
      const refCaract =
        unidadNode.querySelector("caracteristicasunidadconstruccion")?.getAttribute("REF");

      if (!refCaract) {
        innerContent.textContent = "Esta unidad no tiene características asociadas.";
        return;
      }

      const allCaracts =
        window.globalMap?.get("Captura_Geo_V1_4.Captura_Geo.CCA_CaracteristicasUnidadConstruccion") || [];

      const caractNode = allCaracts.find(
        (c) => c.getAttribute("TID") === refCaract
      );

      if (!caractNode) {
        innerContent.textContent = "No se encontró información de la característica asociada.";
        return;
      }

      innerContent.appendChild(buildFormGrid(caractNode));
    }
  }

  // Render inicial
  updateTabs();
  drawContentTab();

  // Agregar panel al wrapper
  wrapper.appendChild(panel);
}



// ==============================
// 🧱 Construcción del grid de campos
// ==============================
function buildFormGrid(node) {
  const grid = document.createElement("div");
  grid.className = "form-grid";

  // Atributos
  Array.from(node.attributes).forEach((a) => {
    if (a.name.startsWith("xmlns")) return;

    const f = document.createElement("div");
    f.className = "field";
    f.innerHTML = `
      <label>${a.name}</label>
      <input readonly class="readonly" value="${a.value}">
    `;

    grid.appendChild(f);
  });

  // Hijos
  Array.from(node.children).forEach((child) => {
    const f = document.createElement("div");
    f.className = "field";
    f.innerHTML = `
      <label>${child.tagName}</label>
      <textarea readonly class="readonly">${child.textContent.trim()}</textarea>
    `;

    grid.appendChild(f);
  });

  return grid;
}
