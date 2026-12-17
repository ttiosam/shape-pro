import Link from "next/link";
import { Chat } from "@/components/Chat";
import type { Mensagem } from "@/lib/chat-acoes";
import { engajamento } from "@/lib/dados";

export const dynamic = "force-dynamic";

export default async function ChatAluno() {
  const eng = await engajamento();
  const { data, error } = await eng.rpc("abrir_conversa");
  const c = ((data ?? []) as { conversa_id: string; liberado: boolean; outro_nome: string }[])[0];
  if (error || !c) {
    return (
      <main>
        <h1>Mensagens</h1>
        <p className="suave">Você ainda não tem um profissional responsável. Ele é definido depois da avaliação física.</p>
        <Link href="/app" className="voltar">← Voltar</Link>
      </main>
    );
  }
  const { data: msgs } = await eng.rpc("ler_mensagens", { p_conversa: c.conversa_id });
  return (
    <main>
      <h1>Mensagens com {c.outro_nome}</h1>
      <p className="suave">Para dúvidas sobre o treino. Em caso de dor forte ou mal-estar, procure atendimento médico.</p>
      <Chat
        conversa={c.conversa_id}
        liberado={c.liberado}
        iniciais={(msgs ?? []) as Mensagem[]}
        avisoBloqueio="O chat com o profissional faz parte do plano Performance. Você ainda pode ler as mensagens anteriores."
      />
    </main>
  );
}
