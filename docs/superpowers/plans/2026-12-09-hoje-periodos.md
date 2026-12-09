# Plano: Hoje por períodos + gaveta Solto

**Primary goal:** o Hugo abre o Hoje e vê o dia em manhã, tarde e noite, joga as coisas soltas num período com um toque, planeja outros dias, tem fixas que aparecem sozinhas, e é avisado do que ficou para trás sem que nada se acumule.

Desenho: `docs/superpowers/specs/2026-12-09-hoje-periodos-design.md` (leia inteiro, inclui os ajustes do advisor). Rascunho: `docs/superpowers/mockups/hoje-periodos-2026-12.html` (opção A + gaveta da C).

Regras de execução: **1 ajudante por vez** (PC de 6 GB). Só `npx tsc --noEmit --singleThreaded` e `npm.cmd test -- --maxWorkers=1` durante o trabalho; e2e (`$env:E2E_PORT=5210`) uma vez no fim de cada fase. Commit por fase, em português no imperativo. Sem push, sem deploy, sem migração remota. Branch: `feat/hoje-periodos`.

## Phase 0: Base existente
> **How this serves the primary goal:** parte do código real.
- `migrations/0006_afazer.sql` (tasks com `date` opcional), `shared/xp.ts` (`taskXpDay`, `XP_DONE_AT_FROM`), `worker/db.ts` (`todoOf`, `DONE_DAY_SQL`, `XP_DAY_SQL`), `worker/routes/tasks.ts` (`GET /api/todo`, POST/PATCH tasks), `shared/status.ts` (`taskStatus`), `shared/report.ts`.
- UI: `src/screens/Today.tsx`, `src/components/TodoList.tsx`, `TaskSheet.tsx`, `TaskRow.tsx`, `WeekStrip.tsx`, `missions/MissionsCard.tsx`, `src/lib/useTodo.ts`, `useWeek.ts`, `api.ts`.
- Missões: `migrations/0005_heroi.sql`, `worker/routes/missions.ts`, `worker/xp.ts` (XP de missões vem de `mission_checks`).

## Phase 1: Dados e API
> **How this serves the primary goal:** guarda período, fixas e o "entendi".
- Migração `0007_periodos.sql`: `tasks` ganha `period`, `dismissed_at`, `routine_id` (adicione colunas com ALTER; índice `UNIQUE(routine_id, date) WHERE routine_id IS NOT NULL`). Tabela `routines` (id, title, period, time, area, difficulty, days texto "0,1,...", created_at, archived_at). Constante de corte `BEHIND_FROM` (data em que entra no ar; use o dia da migração; só tarefas com date >= corte contam como "para trás").
- Missões ativas → `routines` "todo dia" (difficulty por XP: 5,10 baixa; 20 média; 35,50 alta); fixar um corte para as missões migradas **não contarem XP em dobro** (XP de missão só até o corte; a partir dele vale a tarefa da fixa).
- `worker/db.ts`: reverter em `todoOf` o trecho `date < ? AND done_at IS NULL` (nada passa de dia). Nova função de dia: `GET /api/day?date=` devolve, por período, tarefas do dia + ocorrências das fixas daquele dia (sem criar linha) + `solto` + `semPeriodo`; hora define período quando não há `period` (antes de 12h manhã, 12–18h tarde, depois noite).
- `GET /api/behind` (tarefas com data passada >= corte, não feitas, sem `dismissed_at`) e contagem por dia para os pontos vermelhos da semana. `PATCH /api/tasks/:id` aceita `period`, `date`, `dismissed: true`. "Já fiz" = marcar feita hoje (XP em hoje). Dispensar tudo: `POST /api/behind/dismiss`.
- Fixas: `GET/POST /api/routines`, `PATCH/DELETE (arquiva)`. Marcar ocorrência cria a tarefa (`routine_id`+`date`, idempotente pelo índice único); desmarcar limpa `done_at`; pular cria tarefa com `dismissed_at`.
- `taskStatus`/relatório: item dispensado continua "não feita" no resumo da semana e vermelho no dia passado; só some do aviso.
- **Verificar:** testes do worker (migração preserva dados; reverter `todoOf`; corte; fixa sem duplicar; dispensar; XP em hoje).

## Phase 2: Tela Hoje
> **How this serves the primary goal:** é o que o Hugo usa todo dia.
- `Today.tsx`: cabeçalho "N feitas · +XP", faixa da semana com ponto vermelho, aviso "N coisas ficaram para trás" (abre folha com "Entendi", "Já fiz", "Entendi tudo"), 3 períodos (+ "Sem período" no fim), barra de captura mantida (sem dia → Solto), remover `MissionsCard` do Hoje.
- Gaveta **Solto**: folha de baixo no celular (botões Manhã/Tarde/Noite jogam para hoje; segurar o item e escolher outro dia e período) e **coluna ao lado no computador**.
- Planejar outro dia: abrir o dia na faixa e adicionar em um período.
- Folha de **Fixas** (criar, editar, arquivar): título, período, hora opcional, dias da semana (todo dia, seg/qua/sex…).
- Seguir o rascunho; ícones só via `Icon.tsx`, sem emoji, textos pt-BR.
- **Verificar:** e2e novo `tests/e2e/periodos.spec.ts` (jogar do Solto, planejar outro dia, fixa aparece no dia certo, aviso e "Entendi" some do aviso mas fica vermelho no dia passado, desktop com coluna Solto) + ajustar e2e antigos; captura 390 px e 1440 px.

## Phase 3: Verificar
- typecheck, vitest, e2e completo uma vez. Resumo com commits, números e desvios. Sem push/deploy.

## Fora agora
Treino (próximo bloco), review geral do sistema (feito pelo Claude principal depois desta tela), Herói.
