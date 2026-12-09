# Hoje por períodos + gaveta "Solto" (desenho)

Decidido com o Hugo em 2026-12-09. Rascunho aprovado: `docs/superpowers/mockups/hoje-periodos-2026-12.html` (opção A, períodos, com a gaveta da opção C).

## Intenção
O Hugo anota quase tudo solto e decide depois quando fazer. Ele quer abrir o Hoje e ver o dia dividido em **manhã, tarde e noite**, planejar outros dias do mesmo jeito, e ter uma **gaveta "Solto"** (coisas sem dia) de onde joga cada item para um período com um toque. Ele precisa saber o que **ficou para trás**, sem que isso se acumule.

## Metas
- Hoje em 3 períodos; cada item com hora opcional.
- Gaveta "Solto" (a lista sem data de hoje): um toque em Manhã/Tarde/Noite coloca o item em **hoje**. Segurar o item e escolher outro dia coloca em outro dia e período.
- Planejar outro dia: abrir o dia na faixa da semana e adicionar em manhã/tarde/noite; só aparece naquele dia.
- **Fixas** (substituem o cartão "Rotina do dia"): regra com título, período, hora opcional e dias da semana (todo dia, ou seg/qua/sex etc.). Aparece sozinha no dia e período combinados. Pode ser pulada num dia sem apagar a regra.
- **Ficou para trás:** aviso no topo ("N coisas ficaram para trás"). Ao tocar, abre a lista; cada item tem **"Entendi"** (some, sem XP) e **"Já fiz"** (marca como feita hoje, XP do dia de hoje). Há também "Entendi tudo". **Nada passa sozinho para outro dia.**
- Ponto vermelho na faixa da semana nos dias com pendência não dispensada.
- Cabeçalho: "N feitas · +XP" (contador que começa em 0).

## Não-metas / anti-metas
- Não rolar pendências para o dia seguinte. Se o Hugo quiser fazer de novo, ele coloca de novo.
- Não mexer em Treino, Financeiro, Herói nem nas Missões do servidor (a tela Herói nem existe ainda; as missões continuam no banco, só o cartão sai do Hoje).
- Não gravar XP: continua calculado, no dia em que marca (regra já no ar).
- Sem emoji; ícones só via `Icon.tsx`; textos pt-BR.

## Abordagens consideradas (decisão técnica minha, o Hugo não precisa escolher)
1. **Instâncias virtuais (escolhida):** a regra fixa vive numa tabela `routines`; a API monta as ocorrências de cada dia ao responder. Marcar uma ocorrência cria uma tarefa real (`routine_id` + `date`) com `done_at`. Pular cria a tarefa com `dismissed_at`. Sem agendador, sem linhas pré-geradas.
2. Um cron do Worker que cria as tarefas do dia: mais peças, falha silenciosa se o cron não rodar. Descartada.
3. Montar as ocorrências só no navegador: duplicaria regras de XP e de "para trás". Descartada.

## Dados (proposta)
- `tasks`: novas colunas `period` ('morning'|'afternoon'|'night', nulo = sem período), `dismissed_at` (nulo), `routine_id` (nulo).
- `routines`: `id, title, period, time, area, difficulty, days` (lista de 0–6), `created_at, archived_at`.
- Regras: item sem data = Solto. Item com data e sem período = aparece no período pela hora (antes de 12h manhã, 12–18h tarde, depois noite) ou em "Sem período" se não tiver hora.
- "Para trás" = tarefa com `date` anterior a hoje, não feita e sem `dismissed_at`; ocorrência de fixa de dia passado sem tarefa feita ou dispensada **não** conta (a regra não cobra o passado).

## Decisões minhas (o Hugo confere)
- "Já fiz" no aviso conta o XP no dia de hoje, não no dia antigo.
- Fixas não cobram dias passados.
- O cartão de Missões sai do Hoje; as missões ficam intactas no servidor.
- Itens sem hora e sem período ficam num bloco "Sem período" no fim, para não sumir.

## Fica para o construtor
Layout fino, animações, textos exatos, formato dos endpoints, testes.
