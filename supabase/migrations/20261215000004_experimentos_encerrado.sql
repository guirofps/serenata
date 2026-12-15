-- Testes encerrados no painel (15/12): "Definir como campeã e encerrar".
-- Só decide onde o cartão aparece (aba Testes A/B, área de encerrados); o que
-- o site mostra continua vindo de ativo, exposição e pesos.
alter table public.experimentos
  add column if not exists encerrado_em timestamptz,
  add column if not exists campea text;
