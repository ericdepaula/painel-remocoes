// Exportação CSV (separador ';', BOM para o Excel abrir com acentos).
import { ROTULOS } from './campos.js';

const esc = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function paraCSV(linhas, colunas) {
  const cab = colunas.map((c) => esc(ROTULOS[c] || c)).join(';');
  const corpo = linhas.map((l) => colunas.map((c) => esc(l[c])).join(';'));
  return '\uFEFF' + [cab, ...corpo].join('\r\n');
}
