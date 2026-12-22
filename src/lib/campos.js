// Grupos de campos (quem edita o quê), listas fixas e rótulos do protótipo.
// Espelha as listas de checar_campos() em supabase/migrations/0002_permissoes.sql (e os rótulos
// de validar_solicitacao() na 0004): se mudar aqui, mude lá (spec 5.3).
export const CAMPOS_UPA = ['sisreg', 'nome', 'idade', 'data_nascimento', 'peso', 'hd', 'recurso', 'tipo', 'exame', 'exame_em', 'destino_id', 'destino_outro', 'solic', 'iot', 'dva', 'dva_qual', 'acomp', 'pront', 'tipo_vaga', 'h_vaga', 'h_cham', 'h_lig', 'h_cham2'];
export const CAMPOS_PRESTADOR = ['viat', 'h_upa', 'h_sai', 'h_dest', 'h_lib', 'obs_pre', 'viat2', 'h_busca', 'h_sai2', 'h_ret', 'h_lib2'];
export const CAMPOS_AMBOS = ['desf', 'canc_por', 'h_canc', 'mot_canc', 'mot_det', 'obs'];

export const RECURSOS = ['USB – suporte básico', 'USA – UTI móvel'];
export const TIPOS = ['Transferência', 'Avaliação (ida e volta)', 'Exame (ida e volta)', 'Alta para casa'];
export const VAGA_ZERO = 'Vaga zero';
export const TIPOS_VAGA = [VAGA_ZERO, 'UTI', 'Enfermaria', 'Sem vaga'];
export const SITUACOES = ['Em andamento', 'Concluída – paciente entregue no destino', 'Negado – retorno à origem', 'Cancelada'];
export const MOTIVOS_CANCELAMENTO = [
  'Vaga suspensa ou cancelada pelo destino', 'Paciente evoluiu a óbito', 'Piora clínica – sem condições de transporte',
  'Melhora clínica – remoção não necessária', 'Recusa do paciente ou familiar', 'Paciente removido por outro meio',
  'Atraso da prestadora', 'Indisponibilidade de viatura ou equipe da prestadora', 'Destino recusou o recebimento na chegada',
  'Solicitação em duplicidade ou erro', 'Outro',
];

// Coluna do banco -> rótulo exibido (histórico e CSV). Textos do protótipo.
export const ROTULOS = {
  id: 'Nº da solicitação',
  sisreg: 'Nº SISREG',
  nome: 'Nome do paciente',
  data_nascimento: 'Data de nascimento',
  idade: 'Idade',
  peso: 'Peso (kg)',
  hd: 'Hipótese diagnóstica (HD)',
  recurso: 'Recurso',
  tipo: 'Tipo de remoção',
  exame: 'Exame',
  exame_em: 'Data e hora do exame',
  destino_id: 'Destino',
  destino_outro: 'Destino (outro)',
  solic: 'Responsável pela solicitação na unidade',
  iot: 'Paciente em IOT?',
  dva: 'Em uso de drogas vasoativas?',
  dva_qual: 'Quais drogas vasoativas',
  acomp: 'Tem acompanhante?',
  pront: 'Cópia do prontuário separada?',
  tipo_vaga: 'Tipo de vaga',
  vaga_zero: 'Vaga zero?',
  h_vaga: 'Liberação da vaga',
  h_cham: 'Data e hora da solicitação do chamado',
  h_confirm: 'Confirmação de recebimento',
  viat: 'Número da viatura',
  h_upa: 'Chegada da ambulância na unidade',
  h_sai: 'Saída da unidade com o paciente',
  h_dest: 'Chegada ao destino',
  h_lib: 'Equipe liberada no destino',
  h_lig: 'Destino ligou para buscar o paciente',
  h_cham2: 'Nova solicitação do chamado (retorno)',
  h_confirm2: 'Confirmação de recebimento (retorno)',
  viat2: 'Número da viatura (retorno)',
  h_busca: 'Chegada da ambulância ao destino (retorno)',
  h_sai2: 'Saída do destino com o paciente (retorno)',
  h_ret: 'Paciente de volta à unidade',
  h_lib2: 'Equipe liberada na unidade (retorno)',
  desf: 'Situação',
  canc_por: 'Cancelado por',
  h_canc: 'Horário do cancelamento',
  mot_canc: 'Motivo do cancelamento',
  mot_det: 'Detalhe do motivo',
  obs: 'Observações sobre o desfecho',
  obs_pre: 'Ocorrências no transporte',
  criado_em: 'Criada em',
  criado_por_nome: 'Criada por',
  editado_por_nome: 'Editado por',
  finalizado_em: 'Finalizada em',
  competencia: 'Competência',
  campos_gestao: 'Campos preenchidos pela gestão',
};

// Conjunto de colunas que o perfil pode gravar (spec 5.3). editado_por_nome é gravável por todos.
export function camposEditaveis(perfil, config = {}) {
  const s = new Set(CAMPOS_AMBOS);
  s.add('editado_por_nome');
  if (perfil === 'upa' || perfil === 'gestao') CAMPOS_UPA.forEach((c) => s.add(c));
  if (perfil === 'prestador' || (perfil === 'gestao' && config.gestao_edita_prestador)) CAMPOS_PRESTADOR.forEach((c) => s.add(c));
  return s;
}

// vaga_zero é calculada pelo banco a partir de tipo_vaga (0012); solicitação anterior ao campo só tem vaga_zero.
export const tipoVaga = (sol) => sol.tipo_vaga || (sol.vaga_zero ? VAGA_ZERO : null);

// Avaliação e exame são ida e volta: para finalizar, o banco exige o retorno (validar_solicitacao, 0012).
export function ehIdaVolta(tipo) {
  return typeof tipo === 'string' && (tipo.startsWith('Avaliação') || tipo.startsWith('Exame'));
}

// Tipo "Exame (ida e volta)": mostra os campos exame e exame_em (0015).
// Peso no formato brasileiro (72,5); no banco é numérico com ponto (0016).
export const kgBR = (v) => String(v).replace('.', ',');

export const ehExame = (tipo) => typeof tipo === 'string' && tipo.startsWith('Exame');

// "Retorno para Unidade" pode ser indicado em ida e volta e em Transferência (decisão do dono, 12/2026);
// na Transferência a volta é opcional e não é exigida para finalizar.
export function aceitaRetorno(tipo) {
  return ehIdaVolta(tipo) || tipo === 'Transferência';
}
