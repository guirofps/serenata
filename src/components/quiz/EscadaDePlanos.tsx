import { reaisDeCentavos } from "@/lib/indicacao";
import { TEXTO_PLANO, type DegrauEscada, type PlanoEscada, type TextoPlano } from "@/lib/oferta-escada";

/**
 * A ESCADA DE TRÊS PLANOS (teste `oferta_escada`, braço B; desenho aprovado:
 * opção 1 de `docs/oferta-3-opcoes.html`). Só desenha: os valores vêm de
 * `planosDaEscada`, a mesma conta que o servidor cobra.
 *
 * Botões com `aria-pressed` e não rádios nativos: o toque inteiro no cartão
 * escolhe (alvo grande no celular), e o leitor de tela anuncia o estado.
 */
export function EscadaDePlanos({
  degraus,
  escolhido,
  aoEscolher,
  formatar = reaisDeCentavos,
  textos = TEXTO_PLANO,
  rotulo = "Escolha o seu presente",
}: {
  degraus: DegrauEscada[];
  escolhido: PlanoEscada;
  aoEscolher: (p: PlanoEscada) => void;
  /** A Ballad (15/12) passa a moeda do país; a Serenata, real. */
  formatar?: (valor: number) => string;
  textos?: Partial<Record<PlanoEscada, TextoPlano>>;
  rotulo?: string;
}) {
  return (
    <div className="space-y-2.5 text-left" role="group" aria-label={rotulo}>
      {degraus.map((d) => {
        const t = textos[d.plano] ?? TEXTO_PLANO[d.plano];
        const ativo = d.plano === escolhido;
        return (
          <button
            key={d.plano}
            type="button"
            aria-pressed={ativo}
            onClick={() => aoEscolher(d.plano)}
            className={`relative grid w-full grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-background px-3.5 py-3 text-left transition ${
              ativo
                ? "border-2 border-primary bg-primary/5 shadow-[0_6px_18px_-10px_rgba(163,36,59,0.6)]"
                : "border-border"
            }`}
          >
            {t.selo && (
              <span className="absolute -top-2.5 left-11 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                {t.selo}
              </span>
            )}
            <span
              aria-hidden
              className={`grid h-5 w-5 place-items-center rounded-full border-2 ${ativo ? "border-primary" : "border-muted-foreground/40"}`}
            >
              {ativo && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-snug">{t.titulo}</span>
              <span className="block text-xs leading-snug text-muted-foreground">{t.detalhe}</span>
            </span>
            <span className="text-right whitespace-nowrap">
              {d.deCentavos && (
                <span className="block text-[11px] text-muted-foreground line-through">
                  {formatar(d.deCentavos)}
                </span>
              )}
              <span className="font-display text-lg font-semibold">{formatar(d.porCentavos)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
