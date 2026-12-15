import Link from "next/link";

export function Abas({ ativa }: { ativa: "feed" | "grupos" }) {
  return (
    <nav className="abas" aria-label="Comunidade">
      <Link href="/app/comunidade" className={ativa === "feed" ? "ativa" : ""} aria-current={ativa === "feed" ? "page" : undefined}>
        Feed
      </Link>
      <Link href="/app/comunidade/grupos" className={ativa === "grupos" ? "ativa" : ""} aria-current={ativa === "grupos" ? "page" : undefined}>
        Comunidades
      </Link>
    </nav>
  );
}
