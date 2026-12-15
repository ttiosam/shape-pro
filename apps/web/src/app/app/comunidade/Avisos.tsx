export function Avisos({ erro, ok }: { erro?: string; ok?: string }) {
  return (
    <>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso-ok" role="status">{ok}</p>}
    </>
  );
}
