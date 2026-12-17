import Link from "next/link";
import { redirect } from "next/navigation";
import { Chat } from "@/components/Chat";
import type { Mensagem } from "@/lib/chat-acoes";
import { engajamento } from "@/lib/dados";

export const dynamic = "force-dynamic";

export default async function ChatProfissional({ params }: { params: Promise<{ alunoId: string }> }) {
  const { alunoId } = await params;
  const eng = await engajamento();
  const { data, error } = await eng.rpc("abrir_conversa", { p_aluno: alunoId });
  const c = ((data ?? []) as { conversa_id: string; liberado: boolean; outro_nome: string }[])[0];
  if (error || !c) redirect("/pro/chat");
  const { data: msgs } = await eng.rpc("ler_mensagens", { p_conversa: c.conversa_id });
  return (
    <main>
      <Link href={`/pro/alunos/${alunoId}`} className="voltar">← Ficha de {c.outro_nome}</Link>
      <h1>Mensagens com {c.outro_nome}</h1>
      <Chat
        conversa={c.conversa_id}
        liberado={c.liberado}
        iniciais={(msgs ?? []) as Mensagem[]}
        avisoBloqueio="O plano deste aluno não inclui chat. As mensagens anteriores continuam visíveis."
      />
    </main>
  );
}
