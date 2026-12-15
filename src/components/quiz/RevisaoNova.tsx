import { useState, type ComponentType } from "react";
import {
  Baby,
  BookHeart,
  Check,
  Heart,
  Images,
  MessageCircleHeart,
  Mic,
  Music,
  PartyPopper,
  Pencil,
  Sparkles,
  UserRound,
} from "lucide-react";
import type { Locale } from "@/lib/i18n";
import { RECOLHER_ACIMA, textosDaRevisao } from "@/lib/revisao-nova";

// A revisão do braço B do teste `revisao_nova` (`revisao-nova.ts`). Recebe os
// itens já com o RÓTULO de cada resposta (a revisão do Quiz traduz o valor
// gravado pro texto do chip) e só desenha.

export type ItemRevisao = { campo: string; rotulo: string; valor: string };

type Icone = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

const ICONES: Record<string, Icone> = {
  tipo: Sparkles,
  relacao: Heart,
  nome: UserRound,
  filhos: Baby,
  ocasiao: PartyPopper,
  estilo: Music,
  voz: Mic,
  historia1: BookHeart,
  historia2: Images,
  recado: MessageCircleHeart,
};

function Bolinha({ campo }: { campo: string }) {
  const Ic = ICONES[campo] ?? Sparkles;
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
      <Ic className="size-[18px]" aria-hidden />
    </span>
  );
}

function CartaoCurto({
  item,
  inteiro,
  editar,
  aoEditar,
}: {
  item: ItemRevisao;
  inteiro: boolean;
  editar: string;
  aoEditar: () => void;
}) {
  return (
    <button
      type="button"
      onClick={aoEditar}
      aria-label={`${editar}: ${item.rotulo}`}
      className={
        "group relative flex min-w-0 items-center gap-2.5 rounded-2xl border border-border/70 bg-card p-3 text-left shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition hover:border-primary/40 hover:shadow-md active:scale-[0.98]" +
        (inteiro ? " col-span-2" : "")
      }
    >
      <Bolinha campo={item.campo} />
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {item.rotulo}
        </span>
        <span className="block break-words text-[15px] font-semibold leading-snug text-foreground">
          {item.valor}
        </span>
      </span>
      <Pencil
        className="absolute right-2.5 top-2.5 size-3.5 text-muted-foreground/50 transition group-hover:text-primary"
        aria-hidden
      />
    </button>
  );
}

function CartaoLongo({
  item,
  locale,
  aoEditar,
}: {
  item: ItemRevisao;
  locale: Locale;
  aoEditar: () => void;
}) {
  const T = textosDaRevisao(locale);
  const longo = item.valor.length > RECOLHER_ACIMA;
  const [aberto, setAberto] = useState(false);
  const frase = item.campo === "recado";
  return (
    <section className="rounded-2xl border border-border/70 bg-card p-4 text-left shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
      <div className="mb-2 flex items-center gap-2.5">
        <Bolinha campo={item.campo} />
        <h2 className="flex-1 text-sm font-semibold text-foreground">{item.rotulo}</h2>
        <button
          type="button"
          onClick={aoEditar}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-primary transition hover:bg-primary/10"
        >
          <Pencil className="size-3" aria-hidden />
          {T.editar}
        </button>
      </div>
      {frase ? (
        <p className="border-l-2 border-primary/40 pl-3 font-display text-[17px] italic leading-relaxed text-foreground">
          “{item.valor}”
        </p>
      ) : (
        <>
          <p
            className={
              "whitespace-pre-line text-[15px] leading-relaxed text-foreground/85" +
              (longo && !aberto ? " line-clamp-4" : "")
            }
          >
            {item.valor}
          </p>
          {longo && (
            <button
              type="button"
              onClick={() => setAberto((a) => !a)}
              className="mt-1.5 text-xs font-semibold text-primary"
            >
              {aberto ? T.verMenos : T.verTudo}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export function RevisaoNova({
  locale,
  nome,
  curtos,
  longos,
  aoEditar,
}: {
  locale: Locale;
  nome: string;
  curtos: ItemRevisao[];
  longos: ItemRevisao[];
  aoEditar: (campo: string) => void;
}) {
  const T = textosDaRevisao(locale);
  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="space-y-2 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Sparkles className="size-6" aria-hidden />
        </span>
        <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{T.titulo}</h1>
        <p className="text-muted-foreground">{nome ? T.subtitulo(nome) : T.subtituloSemNome}</p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {curtos.map((item, i) => (
          <CartaoCurto
            key={item.campo}
            item={item}
            // Número ímpar de cartões: o último ocupa a linha inteira, sem buraco.
            inteiro={curtos.length % 2 === 1 && i === curtos.length - 1}
            editar={T.editar}
            aoEditar={() => aoEditar(item.campo)}
          />
        ))}
      </div>

      {longos.map((item) => (
        <CartaoLongo
          key={item.campo}
          item={item.campo === "historia1" && nome ? { ...item, rotulo: T.sobre(nome) } : item}
          locale={locale}
          aoEditar={() => aoEditar(item.campo)}
        />
      ))}

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Check className="size-3.5 text-primary" aria-hidden />
          {T.gratis}
        </span>
        <span className="inline-flex items-center gap-1">
          <Pencil className="size-3 text-primary" aria-hidden />
          {T.dica}
        </span>
      </div>
    </div>
  );
}
