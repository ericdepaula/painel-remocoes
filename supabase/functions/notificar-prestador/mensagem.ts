// Texto e destinatários do push por evento (Edge Function notificar-prestador).
// Módulo PURO (sem imports de Deno/npm) para o Vitest importar direto (tests/push-mensagem.test.js).
// LGPD: o aviso aparece na tela bloqueada, então só leva id, recurso, nome do destino e NOMES
// amigáveis de campos — nunca o valor de campo algum (paciente, HD, destino_outro...).

export type Payload = {
  type?: string
  autor: string
  evento: string
  essencial: boolean
  campos?: string[]
  record: {
    id: string
    recurso?: string | null
    destino_nome?: string | null
    iot?: boolean | null
    vaga_zero?: boolean | null
    desf?: string | null
  }
}

const PERFIS = ['upa', 'prestador', 'gestao']

// Todos os perfis menos o autor (autor 'sistema' avisa os três).
export function perfisDestino(autor: string): string[] {
  return PERFIS.filter((p) => p !== autor)
}

// Modo 'todas' recebe tudo; 'essencial' só os eventos essenciais.
export function aceita(modo: string, essencial: boolean): boolean {
  return modo === 'todas' || essencial
}

export function urlDoPerfil(perfil: string): string {
  return '/' + perfil
}

// Rótulos curtos (minúsculos) derivados de ROTULOS em src/lib/campos.js.
const ROTULO_CURTO: Record<string, string> = {
  sisreg: 'nº SISREG',
  nome: 'paciente',
  idade: 'idade',
  data_nascimento: 'data de nascimento',
  peso: 'peso',
  hd: 'hipótese diagnóstica',
  recurso: 'recurso',
  tipo: 'tipo de remoção',
  exame: 'exame',
  exame_em: 'data e hora do exame',
  destino_id: 'destino',
  destino_outro: 'destino',
  solic: 'responsável pela solicitação',
  iot: 'IOT',
  dva: 'drogas vasoativas',
  dva_qual: 'drogas vasoativas',
  acomp: 'acompanhante',
  pront: 'prontuário',
  tipo_vaga: 'tipo de vaga',
  vaga_zero: 'tipo de vaga',
  h_vaga: 'liberação da vaga',
  h_cham: 'solicitação do chamado',
  h_confirm: 'confirmação de recebimento',
  viat: 'viatura',
  h_upa: 'chegada à unidade',
  h_sai: 'saída da unidade',
  h_dest: 'chegada ao destino',
  h_lib: 'equipe liberada',
  h_lig: 'ligação do destino',
  h_cham2: 'chamado do retorno',
  h_confirm2: 'confirmação do retorno',
  viat2: 'viatura do retorno',
  h_busca: 'chegada ao destino (retorno)',
  h_sai2: 'saída do destino (retorno)',
  h_ret: 'retorno à unidade',
  h_lib2: 'equipe liberada (retorno)',
  desf: 'situação',
  canc_por: 'cancelamento',
  h_canc: 'cancelamento',
  mot_canc: 'cancelamento',
  mot_det: 'cancelamento',
  obs: 'observações',
  obs_pre: 'ocorrências no transporte',
}

const AUTOR_NOME: Record<string, string> = { upa: 'UPA', prestador: 'Prestador', gestao: 'Gestão', sistema: 'Sistema' }

function rotulos(campos: string[]): string {
  const vistos: string[] = []
  for (const c of campos) {
    const r = ROTULO_CURTO[c] ?? 'outros dados'
    if (!vistos.includes(r)) vistos.push(r)
  }
  const mostra = vistos.slice(0, 3).join(', ')
  return vistos.length > 3 ? `${mostra} +${vistos.length - 3}` : mostra
}

export function montarMensagem(p: Payload): { title: string; body: string; tag: string; discreta: boolean } {
  const r = p.record
  const recursoCurto = String(r.recurso ?? '').split(' – ')[0].trim() || '—'
  const destino = r.destino_nome || '—'
  const corpoPadrao = `${r.id} · ${recursoCurto} · ${destino}`
  const critica = r.iot === true || r.vaga_zero === true
  const prefixo = critica ? 'CRÍTICA – ' : ''

  let title: string
  let body = corpoPadrao
  switch (p.evento) {
    case 'nova': title = prefixo + 'Nova remoção'; break
    case 'retorno': title = prefixo + 'Retorno de paciente'; break
    case 'critica': title = r.iot === true ? 'CRÍTICA – IOT' : 'CRÍTICA – Vaga zero'; break
    case 'finalizada':
      title = 'Remoção finalizada'
      body = `${r.id} · ${String(r.desf ?? '').split(' – ')[0].trim() || '—'}`
      break
    case 'confirmada':
      title = (p.campos ?? []).includes('h_confirm2') ? 'Retorno recebido pelo prestador' : 'Recebida pelo prestador'
      break
    case 'reaberta': title = 'Remoção de volta em andamento'; body = `${r.id}`; break
    default:
      title = 'Alteração – ' + (AUTOR_NOME[p.autor] ?? p.autor)
      body = `${r.id} · ${rotulos(p.campos ?? [])}`
  }
  return { title, body, tag: p.essencial ? `${r.id}-${p.evento}` : `${r.id}`, discreta: !p.essencial }
}
