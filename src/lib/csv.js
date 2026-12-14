// Exportação CSV (separador ';', BOM para o Excel abrir com acentos).
import { ROTULOS } from './campos.js';

const esc = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// `rotulos` opcional sobrescreve os cabeçalhos de ROTULOS (exportações com colunas próprias).
export function paraCSV(linhas, colunas, rotulos = ROTULOS) {
  const cab = colunas.map((c) => esc(rotulos[c] || ROTULOS[c] || c)).join(';');
  const corpo = linhas.map((l) => colunas.map((c) => esc(l[c])).join(';'));
  return '\uFEFF' + [cab, ...corpo].join('\r\n');
}
