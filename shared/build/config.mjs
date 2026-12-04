// Dataset config validator (design section 4, requirements 1.1 to 1.6).
//
// Pure function: it takes the parsed config and a small context, and returns
// every problem it finds in one pass. It reads no files and imports nothing,
// so it is easy to test. Every problem carries the JSON path of the bad value.
//
// Documented by shared/schema/archive.config.schema.json. A test keeps the
// field lists below and the schema in step.

export const TYPES = ['text', 'number', 'category'];
export const ROLES = ['title', 'subtitle', 'detail-only'];
export const FILTERS = ['facet', 'range'];
export const PAGE_SIZE_MIN = 10;
export const PAGE_SIZE_MAX = 200;
/** Longest `ui.helpText`, in characters (not UTF-16 units). It is a short paragraph under the search hint. */
export const HELP_TEXT_MAX = 600;

// Allowed field names at each level. Anything else is an "unknown field" problem.
export const FIELDS = {
  root: ['id', 'title', 'description', 'source', 'ui', 'defaultSort', 'columns', 'qualityNotes'],
  source: ['csv', 'originalFileName', 'expectRows', 'sha256', 'citation'],
  ui: ['searchPlaceholder', 'helpText', 'pageSize'],
  column: [
    'header', 'key', 'label', 'type', 'search', 'filter', 'sort', 'role',
    'lang', 'expectAscii', 'glosses',
  ],
  qualityNote: ['about', 'text'],
};

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const KEY_PATTERN = /^[a-z][a-z0-9_]*$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
// A simple BCP 47 shape check: language subtag, then optional subtags.
const LANG_PATTERN = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const FOUND_LIST_LIMIT = 20;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNonEmptyString = (v) => typeof v === 'string' && v.length > 0;
const show = (v) => (typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v) ?? String(v));
const join = (path, name) => (path ? `${path}.${name}` : name);

/**
 * Validate a parsed archive config.
 *
 * @param {unknown} config   The parsed JSON of archive.config.json.
 * @param {object}  [context]
 * @param {string[]} [context.headers] Header row of the CSV. Skips the header checks when absent.
 * @param {string}   [context.folder]  Name of the app folder. Skips the id check when absent.
 * @returns {{ ok: boolean,
 *             problems: { path: string, message: string, text: string }[],
 *             warnings: { path: string, message: string, text: string }[] }}
 *   `text` is `path + " " + message`, ready to print.
 */
export function validateConfig(config, context = {}) {
  const problems = [];
  const warnings = [];
  const add = (list, path, message) =>
    list.push({ path, message, text: path === '' ? message : `${path} ${message}` });
  const fail = (path, message) => add(problems, path, message);

  if (!isObject(config)) {
    fail('$', 'config must be a JSON object');
    return { ok: false, problems, warnings };
  }

  const headers = Array.isArray(context.headers) ? context.headers : null;
  const folder = typeof context.folder === 'string' ? context.folder : null;

  // Check that `obj` has no field outside `allowed`.
  const noUnknown = (obj, allowed, path) => {
    for (const name of Object.keys(obj)) {
      if (!allowed.includes(name)) {
        fail(join(path, name), `unknown field (allowed: ${allowed.join(', ')})`);
      }
    }
  };

  // Required non-empty string. Returns true when valid.
  const needString = (obj, name, path) => {
    const p = join(path, name);
    if (!(name in obj)) {
      fail(p, 'is required');
      return false;
    }
    if (!isNonEmptyString(obj[name])) {
      fail(p, `must be a non-empty string (got ${show(obj[name])})`);
      return false;
    }
    return true;
  };

  // Optional boolean.
  const optBoolean = (obj, name, path) => {
    if (name in obj && typeof obj[name] !== 'boolean') {
      fail(join(path, name), `must be true or false (got ${show(obj[name])})`);
    }
  };

  // ---- top level ----
  noUnknown(config, FIELDS.root, '');

  if (needString(config, 'id', '')) {
    if (!ID_PATTERN.test(config.id)) {
      fail('id', `must match ${ID_PATTERN} (got ${show(config.id)})`);
    } else if (folder !== null && config.id !== folder) {
      fail('id', `${show(config.id)} must equal the app folder name ${show(folder)}`);
    }
  }
  needString(config, 'title', '');
  needString(config, 'description', '');

  // ---- source ----
  if (!('source' in config)) {
    fail('source', 'is required');
  } else if (!isObject(config.source)) {
    fail('source', 'must be an object');
  } else {
    const s = config.source;
    noUnknown(s, FIELDS.source, 'source');
    if (needString(s, 'csv', 'source') && /[\\/]/.test(s.csv)) {
      fail('source.csv', `must be a file name with no folder (got ${show(s.csv)})`);
    }
    needString(s, 'citation', 'source');
    if ('originalFileName' in s && !isNonEmptyString(s.originalFileName)) {
      fail('source.originalFileName', `must be a non-empty string (got ${show(s.originalFileName)})`);
    }
    if ('expectRows' in s && !(Number.isInteger(s.expectRows) && s.expectRows >= 0)) {
      fail('source.expectRows', `must be a whole number of 0 or more (got ${show(s.expectRows)})`);
    }
    if ('sha256' in s && !(typeof s.sha256 === 'string' && SHA256_PATTERN.test(s.sha256))) {
      fail('source.sha256', `must be 64 lowercase hex digits (got ${show(s.sha256)})`);
    }
  }

  // ---- ui ----
  if ('ui' in config) {
    if (!isObject(config.ui)) {
      fail('ui', 'must be an object');
    } else {
      const u = config.ui;
      noUnknown(u, FIELDS.ui, 'ui');
      if ('searchPlaceholder' in u && !isNonEmptyString(u.searchPlaceholder)) {
        fail('ui.searchPlaceholder', `must be a non-empty string (got ${show(u.searchPlaceholder)})`);
      }
      if ('helpText' in u) {
        if (!isNonEmptyString(u.helpText)) {
          fail('ui.helpText', `must be a non-empty string (got ${show(u.helpText)})`);
        } else if ([...u.helpText].length > HELP_TEXT_MAX) {
          fail('ui.helpText', `must be at most ${HELP_TEXT_MAX} characters (got ${[...u.helpText].length})`);
        }
      }
      if ('pageSize' in u) {
        const n = u.pageSize;
        if (!Number.isInteger(n) || n < PAGE_SIZE_MIN || n > PAGE_SIZE_MAX) {
          fail('ui.pageSize', `must be a whole number from ${PAGE_SIZE_MIN} to ${PAGE_SIZE_MAX} (got ${show(n)})`);
        }
      }
    }
  }

  // ---- columns ----
  const keys = new Map(); // key -> index of the first column that uses it
  const headerIndex = new Map(); // header -> index of the first column that uses it
  const columnByKey = new Map(); // key -> column object
  const titleIndexes = [];

  if (!('columns' in config)) {
    fail('columns', 'is required');
  } else if (!Array.isArray(config.columns)) {
    fail('columns', 'must be an array');
  } else if (config.columns.length === 0) {
    fail('columns', 'must list at least one column');
  } else {
    config.columns.forEach((col, i) => {
      const path = `columns[${i}]`;
      if (!isObject(col)) {
        fail(path, 'must be an object');
        return;
      }
      noUnknown(col, FIELDS.column, path);

      // header
      if (needString(col, 'header', path)) {
        if (headerIndex.has(col.header)) {
          fail(`${path}.header`, `${show(col.header)} is already used by columns[${headerIndex.get(col.header)}]`);
        } else {
          headerIndex.set(col.header, i);
        }
        if (headers !== null && !headers.includes(col.header)) {
          const shown = headers.slice(0, FOUND_LIST_LIMIT).map(show).join(', ');
          const more = headers.length > FOUND_LIST_LIMIT ? ', …' : '';
          const csvName = isObject(config.source) && isNonEmptyString(config.source.csv)
            ? config.source.csv
            : 'data.csv';
          fail(`${path}.header`, `${show(col.header)} not found in ${csvName} (found: ${shown}${more})`);
        }
      }

      // key
      if (needString(col, 'key', path)) {
        if (!KEY_PATTERN.test(col.key)) {
          fail(`${path}.key`, `must match ${KEY_PATTERN} (got ${show(col.key)})`);
        } else if (keys.has(col.key)) {
          fail(`${path}.key`, `duplicate key ${show(col.key)} (first used by columns[${keys.get(col.key)}])`);
        } else {
          keys.set(col.key, i);
          columnByKey.set(col.key, col);
        }
      }

      needString(col, 'label', path);

      // type
      let typeOk = false;
      if (!('type' in col)) {
        fail(`${path}.type`, 'is required');
      } else if (!TYPES.includes(col.type)) {
        fail(`${path}.type`, `must be one of ${TYPES.join(', ')} (got ${show(col.type)})`);
      } else {
        typeOk = true;
      }

      optBoolean(col, 'search', path);
      optBoolean(col, 'sort', path);
      optBoolean(col, 'expectAscii', path);

      // filter: "facet" (category only), "range" (number only) or null
      if ('filter' in col && col.filter !== null) {
        if (!FILTERS.includes(col.filter)) {
          fail(`${path}.filter`, `must be "facet", "range" or null (got ${show(col.filter)})`);
        } else if (typeOk) {
          if (col.filter === 'facet' && col.type !== 'category') {
            fail(`${path}.filter`, `"facet" needs type "category" (this column is "${col.type}")`);
          }
          if (col.filter === 'range' && col.type !== 'number') {
            fail(`${path}.filter`, `"range" needs type "number" (this column is "${col.type}")`);
          }
        }
      }

      // role
      if ('role' in col) {
        if (!ROLES.includes(col.role)) {
          fail(`${path}.role`, `must be one of ${ROLES.join(', ')} (got ${show(col.role)})`);
        } else if (col.role === 'title') {
          titleIndexes.push(i);
        }
      }

      // lang
      if ('lang' in col && !(typeof col.lang === 'string' && LANG_PATTERN.test(col.lang))) {
        fail(`${path}.lang`, `must be a BCP 47 language tag such as "en" or "zh-Hant" (got ${show(col.lang)})`);
      }

      // glosses: { "<value>": "<English gloss>" }
      if ('glosses' in col) {
        if (!isObject(col.glosses)) {
          fail(`${path}.glosses`, 'must be an object of value to gloss');
        } else {
          for (const [value, gloss] of Object.entries(col.glosses)) {
            if (!isNonEmptyString(gloss)) {
              fail(`${path}.glosses[${show(value)}]`, `must be a non-empty string (got ${show(gloss)})`);
            }
          }
        }
      }
    });

    // Exactly one title column.
    if (titleIndexes.length === 0) {
      fail('columns', 'needs exactly one column with role "title" (found none)');
    } else {
      for (const i of titleIndexes.slice(1)) {
        fail(`columns[${i}].role`, `second "title" column; only one is allowed (first is columns[${titleIndexes[0]}])`);
      }
    }

    // Warn about CSV headers the config does not mention (requirement 1.5).
    if (headers !== null) {
      const listed = new Set(config.columns.filter(isObject).map((c) => c.header));
      headers.forEach((h, i) => {
        if (!listed.has(h)) {
          add(warnings, `headers[${i}]`, `CSV column ${show(h)} is not in the config`);
        }
      });
    }
  }

  // ---- defaultSort: a sortable column key, or null ----
  if ('defaultSort' in config && config.defaultSort !== null) {
    const ds = config.defaultSort;
    if (typeof ds !== 'string') {
      fail('defaultSort', `must be a column key or null (got ${show(ds)})`);
    } else if (!columnByKey.has(ds)) {
      fail('defaultSort', `${show(ds)} is not the key of any column`);
    } else if (columnByKey.get(ds).sort !== true) {
      fail('defaultSort', `column ${show(ds)} is not sortable (set "sort": true on it)`);
    }
  }

  // ---- qualityNotes ----
  if ('qualityNotes' in config) {
    if (!Array.isArray(config.qualityNotes)) {
      fail('qualityNotes', 'must be an array');
    } else {
      config.qualityNotes.forEach((note, i) => {
        const path = `qualityNotes[${i}]`;
        if (!isObject(note)) {
          fail(path, 'must be an object');
          return;
        }
        noUnknown(note, FIELDS.qualityNote, path);
        if (needString(note, 'about', path) && Array.isArray(config.columns) && !columnByKey.has(note.about)) {
          fail(`${path}.about`, `${show(note.about)} is not the key of any column`);
        }
        needString(note, 'text', path);
      });
    }
  }

  return { ok: problems.length === 0, problems, warnings };
}

/**
 * Throw one Error that lists every problem, one per line, when the config is invalid.
 * Returns the warnings when it is valid.
 */
export function assertValidConfig(config, context) {
  const { ok, problems, warnings } = validateConfig(config, context);
  if (!ok) {
    const lines = problems.map((p) => `  ${p.text}`).join('\n');
    throw new Error(`archive.config.json has ${problems.length} problem(s):\n${lines}`);
  }
  return warnings;
}
