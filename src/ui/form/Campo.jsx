// Campos de formulário reutilizáveis (texto, data, lista, Sim/Não) com bloqueio por perfil e tag da gestão.
import { ROTULOS } from '../../lib/campos.js'

// ctx = { f (estado), set(nome, valor), ed (Set editáveis), gestao (campos_gestao), travada }
const livre = (ctx, nome) => ctx.ed.has(nome) && !ctx.travada

function Tag({ ctx, nome }) {
  return ctx.gestao.includes(nome) ? <span className="tag">preenchido pela gestão</span> : null
}

export function Campo({ ctx, nome, tipo = 'text', opcoes, wide, rotulo = ROTULOS[nome], vazio, travado, ...resto }) {
  const off = travado || !livre(ctx, nome)
  const comum = { name: nome, value: ctx.f[nome] ?? '', disabled: off, onChange: (e) => ctx.set(nome, e.target.value), ...resto }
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
  return <label className={`${wide ? 'wide ' : ''}${off ? 'lock' : ''}`.trim()}>{rotulo} <Tag ctx={ctx} nome={nome} />{ctl}</label>
}

// Sim/Não (ou outras opções) em .seg; `valor`/`onMudar` permitem controlar campos que não são coluna.
export function Seg({ ctx, nome, rotulo = ROTULOS[nome], opcoes = ['Sim', 'Não'], valor, onMudar, editavel }) {
  const off = editavel === undefined ? !livre(ctx, nome) : !editavel
  const atual = valor ?? ctx.f[nome] ?? ''
  return (
    <div className={off ? 'lock' : ''}>
      <div className="hint">{rotulo} <Tag ctx={ctx} nome={nome} /></div>
      <div className="seg">
        {opcoes.map((o) => (
          <label key={o}>
            <input type="radio" name={nome} value={o} checked={atual === o} disabled={off}
              onChange={() => (onMudar ? onMudar(o) : ctx.set(nome, o))} />{o}
          </label>
        ))}
      </div>
    </div>
  )
}
