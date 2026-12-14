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

// dd/mm/aaaa HH:mm em Brasília (usado nas exportações).
export function formatarCompleto(iso) {
  const p = partes(iso);
  return p ? `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}` : '';
}

// Minutos -> "2h10" / "45 min" / "—" (igual ao fmt() do protótipo).
export function formatarMinutos(m) {
  if (m == null) return '—';
  const r = Math.round(m); // arredonda o total antes de separar horas/minutos (evita "1h60")
  if (r >= 60) return `${Math.floor(r / 60)}h${String(r % 60).padStart(2, '0')}`;
  return `${r} min`;
}


// Mês corrente 'AAAA-MM' em Brasília (não UTC).
export function mesAtual(agora = new Date()) {
  const p = partes(agora.toISOString());
  return `${p.year}-${p.month}`;
}
