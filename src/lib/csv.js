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

// Baixa o texto como arquivo .csv. A URL do blob só é revogada depois de 1 s: revogar logo após o
// clique cancela o download em alguns navegadores (Safari antigo, Firefox) — e este CSV é o backup.
export function baixarCSV(nomeArquivo, texto) {
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
