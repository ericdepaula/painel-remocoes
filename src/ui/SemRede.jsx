// Aviso fixo no centro da tela quando a lista não carrega (sem internet ou erro do servidor); some quando
// a recarga dá certo. `vazio`: não há lista carregada, então o fundo esconde o "Nenhuma solicitação".
export default function SemRede({ erro, vazio, onTentar }) {
  const semRede = !navigator.onLine || /fetch|network/i.test(erro)
  return (
    <div className={vazio ? 'semrede vazio' : 'semrede'}>
      <div role="alert">
        <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M2 8.5a15 15 0 0 1 5-3M22 8.5A15 15 0 0 0 11 4.6M5.5 12.5a10 10 0 0 1 4-2.4M18.5 12.5a10 10 0 0 0-3-2M9 16.2a5 5 0 0 1 6 0M12 20h.01M3 3l18 18" />
        </svg>
        <h2>{semRede ? 'Sem conexão com a internet' : 'Não foi possível carregar as remoções'}</h2>
        <p>{!semRede ? erro : vazio ? 'Não foi possível carregar as remoções. Verifique a rede.' : 'As remoções na tela podem estar desatualizadas. Verifique a rede.'}</p>
        <button type="button" className="pri" onClick={onTentar}>Tentar de novo</button>
      </div>
    </div>
  )
}
