import { formatLabel } from './utils.js';

export function renderViewer(map) {
  const viewer = document.getElementById('viewer');
  const tabs = document.getElementById('classTabs');
  const stats = document.getElementById('dataStats');
  const formBox = document.getElementById('formContainer');
  const dataEmpty = document.getElementById('dataEmpty');
  const recordSelect = document.getElementById('recordSelect');
  const recordControl = document.getElementById('recordControl');

  tabs.innerHTML = '';
  const classes = Array.from(map.keys());
  if (!classes.length) {
    dataEmpty.classList.remove('hidden');
    dataEmpty.textContent = 'No se encontraron registros en el archivo.';
    return;
  }

  let activeClass = classes[0];
  let activeIndex = 0;

  function renderTabs() {
    tabs.innerHTML = '';
    classes.forEach(id => {
      const rows = map.get(id) || [];
      if (!rows.length) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `${formatLabel(id)} (${rows.length})`;
      if (id === activeClass) btn.classList.add('active');
      btn.onclick = (e) => {
        activeClass = id;
        activeIndex = 0;
        renderTabs();
        renderForm();

        // Si hay más de un registro, mostrar menú flotante
        const rows = map.get(id) || [];
        if (rows.length > 1) {
          showRecordPopup(rows, id, e.target);
        } else {
          // Cerrar popup si existe
          document.querySelectorAll('.popup-panel').forEach(el => el.remove());
        }
      };
      tabs.appendChild(btn);
    });
  }

  function renderForm() {
    const rows = map.get(activeClass) || [];
    stats.textContent = `${formatLabel(activeClass)} - ${rows.length} registro${rows.length !== 1 ? 's' : ''}`;
    if (!rows.length) {
      dataEmpty.classList.remove('hidden');
      dataEmpty.textContent = 'No hay registros para esta clase.';
      formBox.innerHTML = '';
      return;
    }

    dataEmpty.classList.add('hidden');
    const current = rows[activeIndex];
    const grid = document.createElement('div');
    grid.className = 'form-grid';

    // Atributos
    Array.from(current.attributes).forEach(attr => {
      if (attr.name.startsWith('xmlns')) return;
      const f = document.createElement('div');
      f.className = 'field';
      f.innerHTML = `<label>${attr.name}</label>
                     <input class="readonly" readonly value="${attr.value}">`;
      grid.appendChild(f);
    });

    // Hijos
    Array.from(current.children).forEach(child => {
      const f = document.createElement('div');
      f.className = 'field';
      const text = (child.textContent || '').trim();
      f.innerHTML = `<label>${child.tagName}</label>
                     <textarea class="readonly" readonly>${text}</textarea>`;
      grid.appendChild(f);
    });

    formBox.innerHTML = '';
    formBox.appendChild(grid);
    viewer.classList.remove('hidden');
  }

  renderTabs();
  renderForm();
}

// 🧾 Panel flotante para elegir registros (por clase)
function showRecordPopup(records, className, anchor) {
  // Cerrar otros popups
  document.querySelectorAll('.popup-panel').forEach(el => el.remove());

  const panel = document.createElement('div');
  panel.className = 'popup-panel';

  const title = document.createElement('div');
  title.className = 'popup-header';
  title.innerHTML = `
    <span>${className.split('.').pop()} (${records.length})</span>
    <button class="popup-close">✖</button>
  `;
  panel.appendChild(title);

  const list = document.createElement('div');
  list.className = 'popup-body';

  records.forEach((node, i) => {
    const item = document.createElement('div');
    item.className = 'popup-item';
    item.textContent = `Registro ${i + 1}`;
    item.onclick = () => {
      const viewer = document.getElementById('viewer');
      const formBox = document.getElementById('formContainer');
      const grid = document.createElement('div');
      grid.className = 'form-grid';
      formBox.innerHTML = '';

      // Render dinámico de atributos e hijos
      Array.from(node.attributes).forEach(attr => {
        if (attr.name.startsWith('xmlns')) return;
        const f = document.createElement('div');
        f.className = 'field';
        f.innerHTML = `<label>${attr.name}</label>
                       <input class="readonly" readonly value="${attr.value}">`;
        grid.appendChild(f);
      });
      Array.from(node.children).forEach(child => {
        const f = document.createElement('div');
        f.className = 'field';
        f.innerHTML = `<label>${child.tagName}</label>
                       <textarea class="readonly" readonly>${(child.textContent || '').trim()}</textarea>`;
        grid.appendChild(f);
      });
      formBox.appendChild(grid);
      viewer.classList.remove('hidden');
      panel.remove();
    };
    list.appendChild(item);
  });

  panel.appendChild(list);

  document.body.appendChild(panel);

  // Posicionar el popup cerca del botón
  const rect = anchor.getBoundingClientRect();
  panel.style.top = `${rect.bottom + 8}px`;
  panel.style.left = `${rect.left}px`;

  // Cerrar popup
  panel.querySelector('.popup-close').onclick = () => panel.remove();
}

