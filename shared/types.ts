import type { Difficulty, MedalTier } from "./xp";

export type Area = "work" | "school" | "personal";

/** Período do dia de uma tarefa. */
export type Period = "morning" | "afternoon" | "night";

export interface Task {
  id: string;
  title: string;
  /** null = sem data: fica na lista "A fazer" até ser feita (nunca atrasada nem "não feita"). */
  date: string | null;
  time: string | null;
  area: Area | null;
  difficulty: Difficulty;
  doneAt: string | null;
  movedFromId: string | null;
  /** Período escolhido; null = pela hora (antes de 12h manhã, 12h–18h tarde, depois noite) ou "Sem período". */
  period: Period | null;
  /** "Entendi": some do aviso "ficou para trás"; continua vermelha no dia dela e "não feita" no resumo. */
  dismissedAt: string | null;
  /** Fixa de origem (uma tarefa por fixa por dia). */
  routineId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Fixa: regra que aparece sozinha nos dias da semana combinados. */
export interface Routine {
  id: string;
  title: string;
  period: Period | null;
  time: string | null;
  area: Area | null;
  difficulty: Difficulty;
  /** Dias da semana, 0 = domingo ... 6 = sábado. */
  days: number[];
  /** Primeiro dia em que vale. */
  startDate: string;
  createdAt: string;
  archivedAt: string | null;
}

/** Item de um dia: tarefa de verdade, ou a ocorrência de uma fixa que ainda não virou linha (virtual). */
export type DayTask = Task & {
  /** Ocorrência de fixa sem linha no banco (id sintético); marcar cria a tarefa. */
  virtual?: boolean;
  /** "todo dia", "seg · qua · sex": só nas tarefas que vêm de uma fixa. */
  fixed?: string;
};

/** O dia em períodos (GET /api/day). */
export interface DayView {
  date: string;
  morning: DayTask[];
  afternoon: DayTask[];
  night: DayTask[];
  /** Com data e sem período nem hora, mais as sem data feitas nesse dia (riscadas). */
  none: DayTask[];
  /** Gaveta Solto: sem data e não feitas, as mais antigas primeiro. */
  solto: Task[];
  /** Feitas que contam XP neste dia mas não estão acima (ex.: "Já fiz" de um dia passado). */
  doneOther: Task[];
}

/** GET /api/behind: o que ficou para trás (dias desde BEHIND_FROM, não feitas, sem "Entendi"). */
export interface BehindView {
  items: Task[];
  /** Dia -> quantidade ainda no aviso (ponto vermelho da faixa da semana). */
  byDay: Record<string, number>;
}

/** Lista "A fazer" de um dia (GET /api/todo). */
export interface TodoView {
  date: string;
  /** Sem data e não feitas, mais as sem data feitas nesse dia (dia local de done_at). */
  undated: Task[];
  /** Compromissos com date = o dia (feitos ou não). */
  appointments: Task[];
}

export interface DayNote {
  date: string;
  text: string;
}

export interface Folder {
  id: string;
  name: string;
  emoji: string | null;
  createdAt: string;
  openCount: number;
}

export interface Idea {
  id: string;
  folderId: string;
  title: string;
  body: string;
  linkUrl: string | null;
  linkTitle: string | null;
  linkThumb: string | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CaptureResult {
  kind: "task" | "idea";
  title: string;
  date: string | null;
  time: string | null;
  area: Area | null;
  folderId: string | null;
  difficulty: Difficulty;
  source: "ai" | "rules";
}

/** Tarefa não feita do resumo; movedTo = já existe uma cópia em outro dia. */
export type ReportTask = Task & { movedTo?: boolean };

export interface WeekReport {
  start: string;
  end: string;
  done: number;
  notDone: number;
  /** null quando não há tarefas contadas (nada a dividir). */
  percent: number | null;
  perDay: { date: string; done: number; notDone: number }[];
  notDoneTasks: ReportTask[];
  /** XP das tarefas feitas de segunda a sábado. */
  xp: number;
  /** null com 0 XP. */
  medal: MedalTier | null;
  /** Tarefas feitas (seg–sáb) por dificuldade. */
  byDifficulty: Record<Difficulty, number>;
  /** Dia (seg–sáb) com mais XP; o primeiro em caso de empate; null com 0 XP. */
  bestDay: string | null;
}
