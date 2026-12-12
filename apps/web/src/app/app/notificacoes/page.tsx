import Link from "next/link";
import { AtivarPush } from "@/components/AtivarPush";
import { engajamento } from "@/lib/dados";
import { env } from "@/lib/env";
import { marcarLidas } from "./acoes";

export const dynamic = "force-dynamic";

interface Notificacao {
  id: string;
  titulo: string;
  corpo: string | null;
  link: string | null;
  criada_em: string;
  lida_em: string | null;
}

export default async function Notificacoes() {
  const { data } = await (await engajamento())
    .from("notificacao")
    .select("id, titulo, corpo, link, criada_em, lida_em")
    .order("criada_em", { ascending: false })
    .limit(100);
  const lista = (data ?? []) as Notificacao[];
  const naoLidas = lista.filter((n) => !n.lida_em).length;
  return (
    <main>
      <h1>Notificações</h1>
      <AtivarPush chavePublica={env.vapidPublica()} />
      {naoLidas > 0 && (
        <form action={marcarLidas} style={{ marginBottom: 12 }}>
          <button className="secundario">Marcar todas como lidas</button>
        </form>
      )}
      {lista.length === 0 && <p className="suave">Nenhuma notificação.</p>}
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 12 }}>
        {lista.map((n) => (
          <li key={n.id} className={n.lida_em ? "notificacao" : "notificacao nao-lida"}>
            {n.link ? <Link href={n.link}>{n.titulo}</Link> : n.titulo}
            {n.corpo && <div className="suave">{n.corpo}</div>}
            <div className="suave" style={{ fontSize: "0.8rem" }}>
              {new Date(n.criada_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
