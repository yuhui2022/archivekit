/* ArchiveKit template engine — vanilla JS, no dependencies.
 * Reads an app config, loads its CSV, renders a searchable, filterable,
 * sortable, paginated explorer. See .kiro/specs/archivekit-template/.
 */
(function () {
  'use strict';

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* Minimal CSV parser: quoted fields, escaped quotes (""), CRLF, BOM. */
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var rows = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else { inQuotes = false; }
        } else { field += ch; }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field); field = '';
      } else if (ch === '\n') {
        row.push(field); field = '';
        rows.push(row); row = [];
      } else if (ch === '\r') {
        /* skip; \n follows */
      } else {
        field += ch;
      }
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    while (rows.length && rows[rows.length - 1].length === 1 &&
           rows[rows.length - 1][0] === '') rows.pop();
    if (!rows.length) return { headers: [], rows: [] };
    var headers = rows[0].map(function (h) { return h.trim(); });
    var out = [];
    for (var r = 1; r < rows.length; r++) {
      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        obj[headers[c]] = rows[r][c] !== undefined ? rows[r][c] : '';
      }
      out.push(obj);
    }
    return { headers: headers, rows: out };
  }

  function isNumericColumn(rows, key) {
    var seen = 0;
    for (var i = 0; i < rows.length && seen < 200; i++) {
      var v = rows[i][key];
      if (v === '' || v == null) continue;
      seen++;
      if (isNaN(Number(v))) return false;
    }
    return seen > 0;
  }

  function deriveValue(rule, sourceVal) {
    if (rule === 'mw-if-lte-1600') {
      var n = parseFloat(sourceVal);
      if (isNaN(n)) return '';
      return n <= 1600 ? 'MW' : 'SW';
    }
    return '';
  }

  function init(config) {
    var root = document.getElementById('app');
    if (!root) return;
    var pageSize = config.pageSize || 50;
    var state = { query: '', filters: {}, sortKey: null, sortDir: 1, page: 1 };
    var allRows = [];
    var headers = [];
    var numericCols = {};

    root.innerHTML = '<p class="ak-loading">Loading data…</p>';

    fetch(config.csv).then(function (resp) {
      if (!resp.ok) throw new Error('Could not load ' + config.csv +
        ' (HTTP ' + resp.status + ')');
      return resp.text();
    }).then(function (text) {
      var parsed = parseCSV(text);
      headers = parsed.headers;
      allRows = parsed.rows;
      (config.derive || []).forEach(function (d) {
        allRows.forEach(function (row) {
          row[d.name] = deriveValue(d.rule, row[d.source]);
        });
      });
      (config.sortable || []).forEach(function (key) {
        numericCols[key] = isNumericColumn(allRows, key);
      });
      buildUI();
      applyAndRender();
    }).catch(function (err) {
      root.innerHTML = '<p class="ak-error">Could not load the data: ' +
        escapeHtml(err.message) +
        '. This app must be served over HTTP (for example GitHub Pages).' +
        '</p>';
    });

    function buildUI() {
      var html = '';
      html += '<div class="ak-controls">';
      html += '<input id="ak-search" class="ak-search" type="search" ' +
        'placeholder="Search…" aria-label="Search">';
      (config.filters || []).forEach(function (f, i) {
        var values = uniqueValues(f.column);
        html += '<label class="ak-filter"><span>' + escapeHtml(f.label) +
          '</span><select id="ak-filter-' + i + '" data-col="' +
          escapeHtml(f.column) + '"><option value="">All</option>';
        values.forEach(function (v) {
          html += '<option value="' + escapeHtml(v) + '">' +
            escapeHtml(v) + '</option>';
        });
        html += '</select></label>';
      });
      html += '</div>';
      html += '<p id="ak-count" class="ak-count"></p>';
      html += '<div class="ak-table-wrap"><table class="ak-table"><thead><tr>';
      config.columns.forEach(function (col) {
        var sortable = (config.sortable || []).indexOf(col.key) !== -1;
        html += '<th data-col="' + escapeHtml(col.key) + '"' +
          (sortable ? ' class="ak-sortable" title="Click to sort"' : '') +
          '>' + escapeHtml(col.label) + '<span class="ak-arrow"></span></th>';
      });
      html += '</tr></thead><tbody id="ak-body"></tbody></table></div>';
      html += '<div id="ak-pages" class="ak-pages"></div>';
      html += '<div id="ak-detail" class="ak-detail" hidden></div>';
      root.innerHTML = html;

      var search = document.getElementById('ak-search');
      var deb = null;
      search.addEventListener('input', function () {
        clearTimeout(deb);
        deb = setTimeout(function () {
          state.query = search.value.trim();
          state.page = 1;
          applyAndRender();
        }, 150);
      });
      (config.filters || []).forEach(function (f, i) {
        document.getElementById('ak-filter-' + i)
          .addEventListener('change', function (e) {
            state.filters[f.column] = e.target.value;
            state.page = 1;
            applyAndRender();
          });
      });
      root.querySelectorAll('th.ak-sortable').forEach(function (th) {
        th.addEventListener('click', function () {
          var key = th.getAttribute('data-col');
          if (state.sortKey === key) { state.sortDir = -state.sortDir; }
          else { state.sortKey = key; state.sortDir = 1; }
          applyAndRender();
        });
      });
      document.getElementById('ak-body').addEventListener('click',
        function (e) {
          var tr = e.target.closest('tr[data-idx]');
          if (tr) showDetail(Number(tr.getAttribute('data-idx')));
        });
    }

    function uniqueValues(column) {
      var seen = {};
      var vals = [];
      allRows.forEach(function (row) {
        var v = row[column];
        if (v === '' || v == null || seen[v]) return;
        seen[v] = true;
        vals.push(v);
      });
      vals.sort(function (a, b) {
        var na = Number(a), nb = Number(b);
        if (!isNaN(na) && !isNaN(nb)) return na - nb;
        return String(a).localeCompare(String(b), undefined,
          { numeric: true });
      });
      return vals;
    }

    function filteredRows() {
      var q = state.query.toLowerCase();
      /* also match with whitespace removed, so "shuihu" finds "shui hu" */
      var qFlat = q.replace(/\s+/g, '');
      var rows = allRows.filter(function (row) {
        if (q) {
          var hit = false;
          (config.searchable || []).forEach(function (key) {
            var v = row[key];
            if (v != null) {
              var s = String(v).toLowerCase();
              if (s.indexOf(q) !== -1 ||
                  s.replace(/\s+/g, '').indexOf(qFlat) !== -1) {
                hit = true;
              }
            }
          });
          if (!hit) return false;
        }
        for (var col in state.filters) {
          if (state.filters[col] && row[col] !== state.filters[col]) {
            return false;
          }
        }
        return true;
      });
      if (state.sortKey) {
        var key = state.sortKey;
        var dir = state.sortDir;
        var numeric = numericCols[key];
        rows = rows.slice().sort(function (a, b) {
          var va = a[key], vb = b[key];
          if (numeric) {
            var na = parseFloat(va), nb = parseFloat(vb);
            if (isNaN(na) && isNaN(nb)) return 0;
            if (isNaN(na)) return 1;
            if (isNaN(nb)) return -1;
            return (na - nb) * dir;
          }
          return String(va).localeCompare(String(vb), undefined,
            { numeric: true }) * dir;
        });
      }
      return rows;
    }

    function applyAndRender() {
      var rows = filteredRows();
      var totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
      if (state.page > totalPages) state.page = totalPages;
      var start = (state.page - 1) * pageSize;
      var pageRows = rows.slice(start, start + pageSize);

      var count = document.getElementById('ak-count');
      if (!rows.length) {
        count.textContent = state.query ?
          'No records match "' + state.query + '".' :
          'No records match the current filters.';
      } else {
        count.textContent = rows.length.toLocaleString() + ' record' +
          (rows.length === 1 ? '' : 's') + ' · page ' + state.page +
          ' of ' + totalPages.toLocaleString() +
          ' · showing ' + (start + 1).toLocaleString() + '–' +
          Math.min(start + pageSize, rows.length).toLocaleString();
      }

      var body = document.getElementById('ak-body');
      if (!pageRows.length) {
        body.innerHTML = '<tr><td colspan="' + config.columns.length +
          '" class="ak-empty">Nothing to show. ' +
          '<button id="ak-reset" type="button">Reset search and filters' +
          '</button></td></tr>';
        var reset = document.getElementById('ak-reset');
        if (reset) reset.addEventListener('click', function () {
          state.query = '';
          state.filters = {};
          state.page = 1;
          document.getElementById('ak-search').value = '';
          root.querySelectorAll('select').forEach(function (s) {
            s.value = '';
          });
          applyAndRender();
        });
      } else {
        body.innerHTML = pageRows.map(function (row) {
          var idx = allRows.indexOf(row);
          var cells = config.columns.map(function (col) {
            return '<td>' + escapeHtml(row[col.key]) + '</td>';
          }).join('');
          return '<tr data-idx="' + idx + '">' + cells + '</tr>';
        }).join('');
      }

      var pages = document.getElementById('ak-pages');
      var nums = [];
      for (var p = 1; p <= totalPages; p++) {
        if (p === 1 || p === totalPages ||
            Math.abs(p - state.page) <= 2) nums.push(p);
      }
      var btns = '<button type="button" data-page="prev"' +
        (state.page === 1 ? ' disabled' : '') + '>← Previous</button>';
      var last = 0;
      nums.forEach(function (p) {
        if (p - last > 1) btns += '<span class="ak-gap">…</span>';
        btns += '<button type="button" data-page="' + p + '"' +
          (p === state.page ? ' class="ak-current" aria-current="page"' : '') +
          '>' + p + '</button>';
        last = p;
      });
      btns += '<button type="button" data-page="next"' +
        (state.page === totalPages ? ' disabled' : '') + '>Next →</button>';
      pages.innerHTML = btns;
      pages.querySelectorAll('button[data-page]').forEach(function (b) {
        b.addEventListener('click', function () {
          var v = b.getAttribute('data-page');
          if (v === 'prev') state.page = Math.max(1, state.page - 1);
          else if (v === 'next') {
            state.page = Math.min(totalPages, state.page + 1);
          } else state.page = Number(v);
          applyAndRender();
          root.querySelector('.ak-table-wrap').scrollIntoView();
        });
      });

      root.querySelectorAll('th.ak-sortable').forEach(function (th) {
        var arrow = th.querySelector('.ak-arrow');
        if (state.sortKey === th.getAttribute('data-col')) {
          arrow.textContent = state.sortDir === 1 ? ' ↑' : ' ↓';
        } else arrow.textContent = '';
      });
    }

    function showDetail(idx) {
      var row = allRows[idx];
      if (!row) return;
      var detail = document.getElementById('ak-detail');
      var items = [];
      var shown = {};
      config.columns.forEach(function (col) {
        items.push('<dt>' + escapeHtml(col.label) + '</dt><dd>' +
          escapeHtml(row[col.key]) + '</dd>');
        shown[col.key] = true;
      });
      headers.forEach(function (h) {
        if (!shown[h]) {
          items.push('<dt>' + escapeHtml(h) + '</dt><dd>' +
            escapeHtml(row[h]) + '</dd>');
        }
      });
      detail.innerHTML = '<button id="ak-close" type="button" ' +
        'class="ak-close">Close ✕</button><dl>' + items.join('') + '</dl>' +
        '<p class="ak-cite">' + escapeHtml(config.citation || '') + '</p>';
      detail.hidden = false;
      document.getElementById('ak-close').addEventListener('click',
        function () { detail.hidden = true; });
      detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  window.ArchiveKit = { init: init, parseCSV: parseCSV };
})();
