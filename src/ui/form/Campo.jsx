// Campos de formulário reutilizáveis (texto, data, lista, Sim/Não) com bloqueio por perfil e tag da gestão.
import { ROTULOS } from '../../lib/campos.js'

// ctx = { f (estado), set(nome, valor), ed (Set editáveis), gestao (campos_gestao), travada, faltando ({ campo: mensagem }) }
const livre = (ctx, nome) => ctx.ed.has(nome) && !ctx.travada

function Tag({ ctx, nome }) {
  return ctx.gestao.includes(nome) ? <span className="tag">preenchido pela gestão</span> : null
}

// Mensagem em vermelho embaixo do campo obrigatório vazio (a classe .falta pinta o resto).
export const Falta = ({ texto }) => (texto ? <small className="falta-tx">{texto}</small> : null)

export function Campo({ ctx, nome, tipo = 'text', opcoes, wide, rotulo = ROTULOS[nome], vazio, travado, ...resto }) {
  const off = travado || !livre(ctx, nome)
  const falta = ctx.faltando[nome]
  const comum = { name: nome, 'aria-invalid': falta ? true : undefined, value: ctx.f[nome] ?? '', disabled: off, onChange: (e) => ctx.set(nome, e.target.value), ...resto }
  let ctl
  if (opcoes) {
    ctl = (
      <select {...comum}>
        {vazio !== undefined && <option value="">{vazio}</option>}
        {opcoes.map((o) => <option key={o}>{o}</option>)}
      </select>
    )
  } else if (tipo === 'textarea') ctl = <textarea {...comum} />
  else ctl = <input type={tipo === 'data' ? 'datetime-local' : 'text'} {...comum} />
  return <label className={`${wide ? 'wide ' : ''}${off ? 'lock ' : ''}${falta ? 'falta' : ''}`.trim()}>{rotulo} <Tag ctx={ctx} nome={nome} />{ctl}<Falta texto={falta} /></label>
}

// Sim/Não (ou outras opções) em .seg; `valor`/`onMudar` permitem controlar campos que não são coluna.
export function Seg({ ctx, nome, rotulo = ROTULOS[nome], opcoes = ['Sim', 'Não'], valor, onMudar, editavel }) {
  const off = editavel === undefined ? !livre(ctx, nome) : !editavel
  const falta = ctx.faltando[nome]
  const atual = valor ?? ctx.f[nome] ?? ''
  return (
    <div className={`${off ? 'lock ' : ''}${falta ? 'falta' : ''}`.trim()}>
      <div className="hint">{rotulo} <Tag ctx={ctx} nome={nome} /></div>
      <div className="seg">
        {opcoes.map((o) => (
          <label key={o}>
            <input type="radio" name={nome} value={o} checked={atual === o} disabled={off}
              onChange={() => (onMudar ? onMudar(o) : ctx.set(nome, o))} />{o}
          </label>
        ))}
      </div>
      <Falta texto={falta} />
    </div>
  )
}
