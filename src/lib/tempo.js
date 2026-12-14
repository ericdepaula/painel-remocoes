// Conversão entre ISO (UTC) e texto de datetime-local em America/Sao_Paulo.
// Brasil sem horário de verão: offset fixo -03:00 na entrada.
const FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function partes(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return null;
  return Object.fromEntries(FMT.formatToParts(d).map((p) => [p.type, p.value]));
}

export function paraInputLocal(iso) {
  const p = partes(iso);
  return p ? `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` : '';
}

// '' -> null (o Postgres rejeitaria string vazia em timestamptz).
export function deInputLocal(str) {
  if (!str) return null;
  const d = new Date(`${str}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function formatarCurto(iso) {
  const p = partes(iso);
  return p ? `${p.day}/${p.month} ${p.hour}:${p.minute}` : '';
}
