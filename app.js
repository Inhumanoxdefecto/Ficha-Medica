// Utilidades RUT (Chile)
const RutUtils = (() => {
  const clean = (rut) => (rut || '').toString().replace(/[\.\-]/g, '').trim().toUpperCase();
  const dvCalc = (num) => {
    let sum = 0, mul = 2;
    for (let i = num.length - 1; i >= 0; i--) {
      sum += parseInt(num[i], 10) * mul;
      mul = mul === 7 ? 2 : mul + 1;
    }
    const res = 11 - (sum % 11);
    if (res === 11) return '0';
    if (res === 10) return 'K';
    return String(res);
  };
  const validate = (rut) => {
    const c = clean(rut);
    if (!/^\d{7,8}[0-9K]$/.test(c)) return false;
    const num = c.slice(0, -1), dv = c.slice(-1);
    return dvCalc(num) === dv;
  };
  const format = (rut) => {
    const c = clean(rut);
    if (c.length < 2) return c;
    const body = c.slice(0, -1);
    let reversed = body.split('').reverse().join('').replace(/(\d{3})(?=.)/g, '$1.');
    reversed = reversed.split('').reverse().join('');
    return `${reversed}-${c.slice(-1)}`;
  };
  return { clean, validate, format };
})();

// Servicio de datos (simula back end con LocalStorage)
const DataService = (() => {
  const KEY = 'ficha_medica_pacientes';
  const _load = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const _save = (db) => localStorage.setItem(KEY, JSON.stringify(db));

  const upsert = (record, overwrite = false) => {
    const db = _load();
    const rutKey = RutUtils.clean(record.rut);
    const exists = !!db[rutKey];
    if (exists && !overwrite) return { exists, saved: false };
    db[rutKey] = record;
    _save(db);
    return { exists, saved: true };
  };

  const getByRut = (rut) => {
    const db = _load();
    return db[RutUtils.clean(rut)] || null;
  };

  const searchByLastName = (query) => {
    const db = _load();
    const q = (query || '').trim().toLowerCase();
    if (!q) return Object.values(db);
    return Object.values(db).filter(r => (r.apellidos || '').toLowerCase().includes(q));
  };

  const listAll = () => Object.values(_load());

  return { upsert, getByRut, searchByLastName, listAll };
})();

// Validaciones del formulario
const FormValidator = (() => {
  const errors = new Map();
  const setError = (el, msg) => {
    el.classList.add('error');
    let small = el.parentElement.querySelector('.error-msg');
    if (!small) {
      small = document.createElement('small');
      small.className = 'error-msg';
      el.parentElement.appendChild(small);
    }
    small.textContent = msg;
    errors.set(el.id, msg);
  };
  const clearError = (el) => {
    el.classList.remove('error');
    const small = el.parentElement.querySelector('.error-msg');
    if (small) small.remove();
    errors.delete(el.id);
  };
  const validateField = (el) => {
    const val = el.value.trim();
    clearError(el);
    switch (el.id) {
      case 'rut':
        if (!RutUtils.validate(val)) setError(el, 'RUT inválido.');
        break;
      case 'nombres':
      case 'apellidos':
      case 'direccion':
      case 'ciudad':
        if (val.length < 2) setError(el, 'Debe contener al menos 2 caracteres.');
        break;
      case 'telefono':
        if (!/^[+\d][\d\s]{8,14}$/.test(val)) setError(el, 'Teléfono inválido.');
        break;
      case 'email':
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) setError(el, 'Email inválido.');
        break;
      case 'fechaNacimiento': {
        const d = new Date(val);
        const today = new Date();
        if (!(d instanceof Date) || isNaN(d.getTime())) setError(el, 'Fecha inválida.');
        const age = today.getFullYear() - d.getFullYear() - ((today < new Date(today.getFullYear(), d.getMonth(), d.getDate())) ? 1 : 0);
        if (age < 0 || age > 120) setError(el, 'Edad fuera de rango (0–120).');
        break;
      }
      case 'estadoCivil':
        if (!val) setError(el, 'Seleccione una opción.');
        break;
      case 'comentarios':
        if (val.length > 500) setError(el, 'Máximo 500 caracteres.');
        break;
    }
    return !errors.has(el.id);
  };
  const list = () => Array.from(errors.entries()).map(([id, msg]) => ({ id, msg }));
  const hasErrors = () => errors.size > 0;
  return { validateField, list, hasErrors, clearError };
})();

// Helpers de exportación
const Exporter = (() => {
  const toCSV = (rows) => {
    const headers = ['RUT','Nombres','Apellidos','Dirección','Ciudad','Teléfono','Email','FechaNacimiento','EstadoCivil','Comentarios','Actualizado'];
    const esc = (v) => {
      const s = (v ?? '').toString().replace(/\r?\n/g, ' ').trim();
      const needs = /[",;\n]/.test(s);
      return needs ? `"${s.replace(/"/g,'""')}"` : s;
    };
    const mapRow = (r) => [
      r.rut, r.nombres, r.apellidos, r.direccion, r.ciudad,
      r.telefono, r.email, r.fechaNacimiento, r.estadoCivil, r.comentarios || '', r.updatedAt || ''
    ].map(esc).join(',');
    return [headers.join(','), ...rows.map(mapRow)].join('\n');
  };

  const download = (blob, filename) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 0);
  };

  const exportCSV = (rows) => {
    const csv = toCSV(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const ts = new Date().toISOString().replace(/[:T]/g,'-').slice(0,16);
    download(blob, `fichas_${ts}.csv`);
  };

  const exportPDF = (rows) => {
    // Vista imprimible → el usuario guarda como PDF
    const popup = window.open('', '_blank', 'width=1024,height=768');
    const ts = new Date().toLocaleString();
    const tableRows = rows.map(r => `
      <tr>
        <td>${r.rut}</td>
        <td>${r.nombres}</td>
        <td>${r.apellidos}</td>
        <td>${r.ciudad}</td>
        <td>${r.telefono}</td>
        <td>${r.email}</td>
      </tr>`).join('');
    popup.document.write(`
      <html><head><meta charset="utf-8">
      <title>Exportación — Fichas</title>
      <style>
        body{font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;padding:16px}
        h1{font-size:18px;margin:0 0 8px}
        .muted{color:#555;margin:0 0 12px}
        table{width:100%;border-collapse:collapse}
        th,td{border:1px solid #888;padding:6px 8px;text-align:left;font-size:12px}
        thead{background:#eee}
      </style></head><body>
        <h1>Fichas Médicas — Exportación</h1>
        <p class="muted">Generado: ${ts} — Registros: ${rows.length}</p>
        <table>
          <thead><tr><th>RUT</th><th>Nombres</th><th>Apellidos</th><th>Ciudad</th><th>Teléfono</th><th>Email</th></tr></thead>
          <tbody>${tableRows || '<tr><td colspan="6">Sin datos</td></tr>'}</tbody>
        </table>
        <script>window.onload = () => setTimeout(() => window.print(), 150);</script>
      </body></html>
    `);
    popup.document.close();
  };

  return { exportCSV, exportPDF };
})();

// UI & eventos
(function init(){
  const form = document.getElementById('fichaForm');
  const fields = Array.from(form.querySelectorAll('input, select, textarea'));
  const errorSummary = document.getElementById('errorSummary');
  const errorList = document.getElementById('errorList');
  const buscar = document.getElementById('busquedaApellido');
  const tabla = document.getElementById('tablaResultados').querySelector('tbody');
  const dialogCerrar = document.getElementById('dialogCerrar');
  const btnCancelarCerrar = document.getElementById('btnCancelarCerrar');
  const btnConfirmarCerrar = document.getElementById('btnConfirmarCerrar');
  const btnLimpiar = document.getElementById('btnLimpiar');
  const exportScope = document.getElementById('exportScope');
  const btnExportCSV = document.getElementById('btnExportCSV');
  const btnExportPDF = document.getElementById('btnExportPDF');

  let currentRows = [];

  // Validaciones en blur
  fields.forEach(el => {
    el.addEventListener('blur', () => FormValidator.validateField(el));
    el.addEventListener('input', () => {
      if (el.classList.contains('error')) FormValidator.validateField(el);
    });
  });

  // Guardar
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // Validar todo
    let allValid = true;
    fields.forEach(el => { if (el.hasAttribute('required')) allValid &= FormValidator.validateField(el); });
    if (FormValidator.hasErrors()) {
      errorList.innerHTML = '';
      FormValidator.list().forEach(({id, msg}) => {
        const li = document.createElement('li');
        li.textContent = `${id}: ${msg}`;
        errorList.appendChild(li);
      });
      errorSummary.hidden = false;
      errorSummary.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    errorSummary.hidden = true;

    // Construir registro
    const record = {
      rut: RutUtils.format(document.getElementById('rut').value),
      nombres: document.getElementById('nombres').value.trim(),
      apellidos: document.getElementById('apellidos').value.trim(),
      direccion: document.getElementById('direccion').value.trim(),
      ciudad: document.getElementById('ciudad').value.trim(),
      telefono: document.getElementById('telefono').value.trim(),
      email: document.getElementById('email').value.trim(),
      fechaNacimiento: document.getElementById('fechaNacimiento').value,
      estadoCivil: document.getElementById('estadoCivil').value,
      comentarios: document.getElementById('comentarios').value.trim(),
      updatedAt: new Date().toISOString()
    };

    const existing = DataService.getByRut(record.rut);
    if (existing) {
      const overwrite = confirm('Ya existe un registro con este RUT. ¿Desea sobrescribirlo?');
      const res = DataService.upsert(record, overwrite);
      if (!res.saved) return; // usuario canceló
    } else {
      DataService.upsert(record, true);
    }

    alert('Registro guardado correctamente.');
    refreshResults();
  });

  // Limpiar
  btnLimpiar.addEventListener('click', () => {
    form.reset();
    fields.forEach(el => FormValidator.clearError(el));
    errorSummary.hidden = true;
  });

  // Cerrar
  document.getElementById('btnCerrar').addEventListener('click', () => dialogCerrar.showModal());
  btnCancelarCerrar.addEventListener('click', () => dialogCerrar.close());
  btnConfirmarCerrar.addEventListener('click', () => {
    dialogCerrar.close();
    try { window.close(); } catch(e) {}
    document.body.innerHTML = '<div class="container"><h2>Aplicación cerrada</h2><p class="muted">Puede recargar la página para volver.</p></div>';
  });

  // Búsqueda y tabla
  const refreshResults = () => {
    const q = buscar.value;
    const rows = DataService.searchByLastName(q);
    currentRows = rows.slice(0); // copia para exportación
    tabla.innerHTML = '';
    if (!rows.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.className = 'muted';
      td.textContent = 'No hay resultados.';
      tr.appendChild(td);
      tabla.appendChild(tr);
      return;
    }
    rows.sort((a,b) => a.apellidos.localeCompare(b.apellidos) || a.nombres.localeCompare(b.nombres));
    rows.forEach(r => {
      const tr = document.createElement('tr');
      tr.innerHTML = \`
        <td>\${r.rut}</td>
        <td>\${r.nombres}</td>
        <td>\${r.apellidos}</td>
        <td>\${r.ciudad}</td>
        <td>\${r.telefono}</td>
        <td>\${r.email}</td>\`;
      tr.addEventListener('click', () => loadIntoForm(r));
      tabla.appendChild(tr);
    });
  };
  buscar.addEventListener('input', refreshResults);

  const loadIntoForm = (r) => {
    document.getElementById('rut').value = r.rut;
    document.getElementById('nombres').value = r.nombres;
    document.getElementById('apellidos').value = r.apellidos;
    document.getElementById('direccion').value = r.direccion;
    document.getElementById('ciudad').value = r.ciudad;
    document.getElementById('telefono').value = r.telefono;
    document.getElementById('email').value = r.email;
    document.getElementById('fechaNacimiento').value = r.fechaNacimiento;
    document.getElementById('estadoCivil').value = r.estadoCivil;
    document.getElementById('comentarios').value = r.comentarios || '';
    document.getElementById('nombres').focus();
  };

  // Exportar
  const getScopeRows = () => exportScope.value === 'all' ? DataService.listAll() : currentRows;
  btnExportCSV.addEventListener('click', () => {
    const rows = getScopeRows();
    Exporter.exportCSV(rows);
  });
  btnExportPDF.addEventListener('click', () => {
    const rows = getScopeRows();
    Exporter.exportPDF(rows);
  });

  // Precarga opcional de datos de ejemplo
  if (!DataService.searchByLastName('').length) {
    const demo = [
      {rut:'12.345.678-5',nombres:'Ana María',apellidos:'Pérez Soto',direccion:'Av. Siempre Viva 123',ciudad:'Puerto Varas',telefono:'+56911112222',email:'ana@example.com',fechaNacimiento:'1990-05-12',estadoCivil:'Soltero/a',comentarios:'—',updatedAt:new Date().toISOString()},
      {rut:'9.876.543-2',nombres:'Luis Alberto',apellidos:'González Rivas',direccion:'Calle Lago 456',ciudad:'Puerto Montt',telefono:'+56933334444',email:'luis@example.com',fechaNacimiento:'1985-09-20',estadoCivil:'Casado/a',comentarios:'Alergia a penicilina',updatedAt:new Date().toISOString()}
    ];
    demo.forEach(r => DataService.upsert(r, true));
  }

  refreshResults();
})();