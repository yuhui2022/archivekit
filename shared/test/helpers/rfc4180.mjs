// Independent RFC 4180 reader for tests only. It must not use csv-parse.
// Input is text. It removes one leading BOM, and keeps every cell as read.
// Quoted cells keep their line breaks (LF stays LF, CRLF stays CRLF).
// Records end at CRLF, LF or CR outside quotes. Empty lines are skipped.
export function readRfc4180(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const records = [];
  let row = [], cell = '', quoted = false, started = false;
  const endCell = () => { row.push(cell); cell = ''; started = true; };
  const endRow = () => {
    if (started || cell !== '') { endCell(); records.push(row); }
    row = []; cell = ''; started = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') { quoted = true; started = true; }
    else if (c === ',') endCell();
    else if (c === '\r' || c === '\n') { if (c === '\r' && text[i + 1] === '\n') i++; endRow(); }
    else cell += c;
  }
  if (quoted) throw new Error('Unterminated quoted cell');
  endRow();
  return records;
}
