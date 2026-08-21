// Type d'icône — purement visuel, choisi dans la grille "Type d'action" du
// formulaire de création. Ne dit rien sur le comportement.
export type TaskIconType =
  | 'call'
  | 'message'
  | 'document'
  | 'payment'
  | 'event'
  | 'checklist'
  | 'goal';

// Action exécutable, optionnelle et indépendante de l'icône.
export type TaskActionExecType = 'call' | 'open_url' | 'whatsapp' | 'email';

export interface TaskAction {
  type:    TaskActionExecType;
  payload: string;
  label:   string;
}

// ─── Mode de rappel ─────────────────────────────────────────────────────────
// Discriminant explicite : pilote quel picker afficher dans le formulaire de
// création et quelle logique de déclenchement s'applique côté store.

export type TaskReminderMode = 'time' | 'location';

// ─── Localisation (Pro) ───────────────────────────────────────────────────────
// Le déclenchement réel (geofencing en arrière-plan) vit dans lib/geofencing.ts.

export interface TaskLocation {
  label:        string;             // adresse ou nom du lieu, affiché à l'utilisateur
  latitude:     number;
  longitude:    number;
  radiusMeters: number;
  triggerOn:    'arrive' | 'leave'; // notification à l'entrée ou à la sortie de la zone
}

// ─── Task ─────────────────────────────────────────────────────────────────────

export type TaskCategory   = 'work' | 'personal' | 'health';
export type TaskPriority   = 'low' | 'medium' | 'high' | 'critical';
export type TaskStatus     = 'pending' | 'in_progress' | 'completed' | 'snoozed' | 'failed';
export type TaskRecurrence = 'daily' | 'weekdays' | 'weekly' | 'monthly';

export interface Task {
  id:           string;
  title:        string;
  description?: string;
  category:     TaskCategory;
  iconType:     TaskIconType;
  priority:     TaskPriority;
  status:       TaskStatus;
  reminderMode: TaskReminderMode;
  // Requis si reminderMode === 'time'. Absent si reminderMode === 'location'.
  scheduledAt?: string;         // ISO string
  completedAt?: string;
  garantId?:    string;
  // Id de l'alerte Garant programmée côté backend — posé après coup, de
  // façon asynchrone, par la synchronisation dans tasks.store.ts. Jamais
  // fourni par l'utilisateur (absent de CreateTaskDTO).
  notificationId?: string;
  action?:      TaskAction;
  location?:    TaskLocation;   // requis si reminderMode === 'location', Pro uniquement
  recurrence?:  TaskRecurrence; // pertinent uniquement pour reminderMode === 'time'
  createdAt:    string;
  updatedAt:    string;
}

export interface CreateTaskDTO {
  title:        string;
  description?: string;
  category:     TaskCategory;
  iconType:     TaskIconType;
  priority:     TaskPriority;
  reminderMode: TaskReminderMode;
  scheduledAt?: string;
  garantId?:    string;
  action?:      TaskAction;
  location?:    TaskLocation;
  recurrence?:  TaskRecurrence;
}

export interface UpdateTaskDTO extends Partial<CreateTaskDTO> {
  status?: TaskStatus;
}