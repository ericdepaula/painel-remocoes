// Conversão linha do banco <-> estado do formulário (strings) e cálculo do que mudou.
import { kgBR, tipoVaga } from './campos.js';
import { deInputLocal, paraInputLocal } from './tempo.js';

const BOOLS = new Set(['iot', 'dva', 'acomp', 'pront', 'vaga_zero']);
const INTS = new Set(['destino_id']);
const ehData = (k) => k.startsWith('h_') || k === 'exame_em';

export function linhaParaForm(linha) {
  const f = {};
  for (const [k, v] of Object.entries(linha)) {
    if (v === null || v === undefined) f[k] = '';
    else if (BOOLS.has(k)) f[k] = v ? 'Sim' : 'Não';
    else if (ehData(k)) f[k] = paraInputLocal(v);
    else if (k === 'peso') f[k] = kgBR(v);
    else if (typeof v === 'number') f[k] = String(v);
    else f[k] = v;
  }
  if (tipoVaga(linha)) f.tipo_vaga = tipoVaga(linha);
  return f;
}

// Só converte as chaves presentes; '' vira null em tudo (review focus 5).
export function formParaLinha(form) {
  const l = {};
  for (const [k, v] of Object.entries(form)) {
    if (v === '' || v === null || v === undefined) l[k] = null;
    else if (BOOLS.has(k)) l[k] = v === 'Sim';
    else if (INTS.has(k)) l[k] = Number.parseInt(v, 10);
    else if (ehData(k)) l[k] = deInputLocal(v);
    else if (k === 'peso') l[k] = Number(v.replace(',', '.'));
    else if (k === 'idade' && /^\d+$/.test(v.trim())) l[k] = `${+v} ${+v === 1 ? 'ano' : 'anos'}`; // só o número = anos (0014)
    else l[k] = v;
  }
  return l;
}

// Só as chaves editáveis cujo valor mudou: evita sobrescrever campo de outro perfil (spec 5.4).
export function diferenca(original, atual, editaveis) {
  const d = {};
  for (const k of Object.keys(atual)) {
    if (editaveis.has(k) && (original[k] ?? '') !== (atual[k] ?? '')) d[k] = atual[k];
  }
  return d;
}
