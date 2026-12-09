-- Hoje por períodos: período, "entendi" e fixas.
-- Tarefas ganham período (manhã, tarde ou noite, nulo = pela hora ou "Sem período"), dispensada do aviso
-- "ficou para trás" e a fixa de origem. Nada é apagado nem recriado: só colunas novas.
ALTER TABLE tasks ADD COLUMN period TEXT CHECK (period IN ('morning', 'afternoon', 'night'));
ALTER TABLE tasks ADD COLUMN dismissed_at TEXT;
ALTER TABLE tasks ADD COLUMN routine_id TEXT;
-- Uma tarefa por fixa por dia: marcar duas vezes nunca duplica.
CREATE UNIQUE INDEX idx_tasks_routine_day ON tasks(routine_id, date) WHERE routine_id IS NOT NULL;

-- Fixas: regra que aparece sozinha nos dias combinados (days = "0,1,...,6", 0 = domingo).
-- A ocorrência de um dia só vira linha em tasks quando é marcada, desmarcada ou pulada.
CREATE TABLE routines (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  period TEXT CHECK (period IN ('morning', 'afternoon', 'night')),
  time TEXT,
  area TEXT,
  difficulty TEXT NOT NULL DEFAULT 'medium',
  days TEXT NOT NULL,
  start_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  archived_at TEXT
);

-- Missões ativas viram fixas "todo dia" a partir de 2026-12-10 (mesmo id, XP 5 e 10 = baixa, 20 = média, 35 e 50 = alta,
-- atributo mental = escola, profissional = trabalho, os demais sem área). O corte é o mesmo de
-- shared/periods.ts (BEHIND_FROM).
INSERT INTO routines (id, title, period, time, area, difficulty, days, start_date, created_at, archived_at)
  SELECT id, title, NULL, NULL,
    CASE attribute WHEN 'mental' THEN 'school' WHEN 'profissional' THEN 'work' ELSE NULL END,
    CASE WHEN xp <= 10 THEN 'low' WHEN xp <= 20 THEN 'medium' ELSE 'high' END,
    '0,1,2,3,4,5,6',
    CASE WHEN start_date > '2026-12-10' THEN start_date ELSE '2026-12-10' END,
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), NULL
  FROM missions WHERE archived_date IS NULL ORDER BY position, created_at;
-- Contam XP sem duplicar: a missão vale até 2026-12-09 e de 2026-12-10 em diante vale a tarefa da fixa.
-- mission_checks não é tocado (o XP do passado fica) e a API recusa marcar missão arquivada em 12-10 ou depois.
UPDATE missions SET archived_date = CASE WHEN start_date > '2026-12-10' THEN start_date ELSE '2026-12-10' END,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE archived_date IS NULL;
