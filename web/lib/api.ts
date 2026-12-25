import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// The server only answers logged-in members. The login is remembered on this
// device until it expires (90 days) or someone logs out.
const TOKEN_KEY = 'taskTrackerToken';
const USER_KEY = 'taskTrackerUser';
const CHANGED = 'lizen-login';

export interface AuthUser {
  telegramId: string;
  name: string;
}

const announce = () => window.dispatchEvent(new Event(CHANGED));

export const auth = {
  getToken: (): string | null => (typeof window === 'undefined' ? null : localStorage.getItem(TOKEN_KEY)),
  getUser: (): AuthUser | null => {
    if (typeof window === 'undefined') return null;
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as AuthUser | null;
    } catch {
      return null;
    }
  },
  save: (token: string, user: AuthUser) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    announce();
  },
  clear: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    announce();
  },
  /** Calls back on every login and logout, also from another tab. */
  onChange: (callback: () => void) => {
    window.addEventListener(CHANGED, callback);
    window.addEventListener('storage', callback);
    return () => {
      window.removeEventListener(CHANGED, callback);
      window.removeEventListener('storage', callback);
    };
  },
};

api.interceptors.request.use((request) => {
  const token = auth.getToken();
  if (token) request.headers.Authorization = `Bearer ${token}`;
  return request;
});

// An expired login brings the login screen back.
api.interceptors.response.use(undefined, (error) => {
  if (error?.response?.status === 401 && auth.getToken()) auth.clear();
  return Promise.reject(error);
});

export interface User {
  telegramId: string;
  username: string;
  xp: number;
  weeklyXp: number;
  level: number;
  streaks: Record<string, number>;
  lastCompletions: Record<string, string>;
}

export interface Task {
  _id: string;
  name: string;
  description: string;
  type: string;
  schedule: {
    time?: string;
    days?: number[];
    date?: string;
  };
  xpReward: number;
  active: boolean;
  createdBy: string;
  assignedTo?: string[]; // Array of user IDs
  area?: string; // category; the server adds a new name to the right list
  startDate?: string; // 'YYYY-MM-DD'; repeating tasks start here (else on the day they were made)
  endDate?: string;   // 'YYYY-MM-DD'; repeating tasks stop after this day, then archive themselves
}

export interface Completion {
  _id: string;
  taskId: Task;
  userId: string;
  completed: boolean;
  xpEarned: number;
  streakCount: number;
  completedAt: string;
}

// The plan from the notebook: owner → area → items. See /plan.
export interface StructureArea {
  _id?: string;
  owner: 'li' | 'zen' | 'lizen';
  area: string;
  items: string[];
  sort?: number;
}

// Both start the week on `start` (100) points. Each day is worth 15 points,
// split over that person's tasks that day: a task never answered costs its
// full share, a No (or a counter short of its target) 2/3 of it. `atStake`
// is what today's open tasks would cost if the day closed now.
export interface WeekScore {
  points: number;
  start: number;
  lost: number;
  atStake: number;
  /** Share of the tasks due so far that were done. */
  percent: number;
  due: number;
  done: number;
  missed: number;
  ignored: number;
  excused: number;
  pending: number;
}

// What the lower score may have to do; both can edit the list.
export interface Dare {
  _id: string;
  text: string;
  addedBy: string;
  addedByName: string;
}

export interface OwedDare {
  userId: string;
  name: string;
  index: number;
  dare: string;
}

export interface WeekReport {
  weekKey: string;
  members: { userId: string; name: string; xp: number; score?: WeekScore; excusesLeft: number }[];
}

// Today's checklist for both members (GET /api/board).
export interface BoardItem {
  _id: string;
  taskId: string;
  taskName: string;
  time?: string;
  status: 'pending' | 'done' | 'missed' | 'ignored' | 'excused' | 'void';
  progress: number;
  target: number;
  unit: string;
}

export interface BoardMember {
  userId: string;
  name: string;
  done: number;
  total: number;
  items: BoardItem[];
  weeklyXp: number;
}

export interface Board {
  today: string;
  now: string;
  members: BoardMember[];
}

// Every task of every day, for the calendar (GET /api/history).
export interface HistoryItem {
  taskId: string;
  name: string;
  time?: string;
  area?: string;
  /** planned: a coming day, worked out from the schedule. */
  status: 'pending' | 'done' | 'missed' | 'ignored' | 'excused' | 'planned';
  progress: number;
  target: number;
  unit?: string;
  /** The day was reset: still shown, but it costs no points. */
  waived?: boolean;
}

export interface HistoryMember {
  done: number;
  total: number;
  failed: number;
  pending: number;
  waived: number;
  penalty: number;
  items: HistoryItem[];
}

export interface HistoryReport {
  today: string;
  members: { userId: string; name: string }[];
  days: { date: string; members: Record<string, HistoryMember> }[];
}

// Streaks (GET /api/habits). `days` has one letter per day since
// `from`: D done, P partly, M missed, E excused, W not counted, O open, . not due.
export interface HabitPerson {
  from: string;
  days: string;
  next: string | null;
  streak: number;
  best: number;
  done: number;
  due: number;
  rate: number | null;
  /** 0 = Sunday. */
  weekdays: { done: number; due: number }[];
}

export interface Habit {
  key: string;
  taskId: string;
  name: string;
  area: string;
  unit: string;
  target: number;
  time: string;
  people: Record<string, HabitPerson>;
}

export interface HabitReport {
  today: string;
  /** All tasks together: `days` holds 0-4 for how much of the day was done. */
  members: { userId: string; name: string; from: string; days: string; done: number; streak: number; best: number }[];
  habits: Habit[];
}

export const apiService = {
  getHistory: async (from: string, to: string): Promise<HistoryReport> => {
    const response = await api.get('/api/history', { params: { from, to } });
    return response.data;
  },

  getHabits: async (): Promise<HabitReport> => {
    const response = await api.get('/api/habits');
    return response.data;
  },

  getBoard: async (): Promise<Board> => {
    const response = await api.get('/api/board');
    return response.data;
  },

  getWeek: async (week?: string): Promise<WeekReport> => {
    const response = await api.get('/api/week', { params: week ? { week } : {} });
    return response.data;
  },

  // Dares: the list the week's lower score gets one from, and those owed.
  getDares: async (): Promise<{ dares: Dare[]; owed: OwedDare[] }> => {
    const response = await api.get('/api/dares');
    return response.data;
  },
  addDare: async (text: string): Promise<Dare> => {
    const response = await api.post('/api/dares', { text });
    return response.data;
  },
  updateDare: async (id: string, text: string): Promise<Dare> => {
    const response = await api.put(`/api/dares/${id}`, { text });
    return response.data;
  },
  deleteDare: async (id: string): Promise<void> => {
    await api.delete(`/api/dares/${id}`);
  },
  completeOwedDare: async (owed: OwedDare): Promise<OwedDare[]> => {
    const response = await api.post('/api/dares/owed/done', { userId: owed.userId, index: owed.index, dare: owed.dare });
    return response.data.owed;
  },

  // Log in as one member; the token is attached to every later request.
  login: async (password: string): Promise<AuthUser> => {
    const response = await api.post('/api/auth/login', { password });
    auth.save(response.data.token, response.data.user);
    return response.data.user;
  },

  // The plan: who owns which area, and what is inside each
  getStructure: async (): Promise<StructureArea[]> => {
    const response = await api.get('/api/structure');
    return response.data;
  },

  // Get all users
  getUsers: async (): Promise<User[]> => {
    const response = await api.get('/api/users');
    return response.data;
  },

  // Get user by telegram ID
  getUser: async (telegramId: string): Promise<User> => {
    const response = await api.get(`/api/users/${telegramId}`);
    return response.data;
  },

  // Get all tasks
  getTasks: async (): Promise<Task[]> => {
    const response = await api.get('/api/tasks');
    return response.data;
  },

  // Get completions
  getCompletions: async (params?: {
    userId?: string;
    taskId?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<Completion[]> => {
    const response = await api.get('/api/completions', { params });
    return response.data;
  },

  // Get stats summary
  getStatsSummary: async () => {
    const response = await api.get('/api/stats/summary');
    return response.data;
  },

  // Create a new task
  createTask: async (taskData: {
    name: string;
    description?: string;
    type: string;
    schedule?: {
      time?: string;
      days?: number[];
      date?: string;
    };
    createdBy: string;
    assignedTo?: string[];
    xpReward?: number;
    area?: string;
  }): Promise<Task> => {
    const response = await api.post('/api/tasks', taskData);
    return response.data;
  },

  // Update a task
  updateTask: async (taskId: string, updates: Partial<Task>): Promise<Task> => {
    const response = await api.put(`/api/tasks/${taskId}`, updates);
    return response.data;
  },

  // Delete a task
  deleteTask: async (taskId: string): Promise<{ success: boolean; message: string }> => {
    const response = await api.delete(`/api/tasks/${taskId}`);
    return response.data;
  },

  // Mark task as complete/incomplete
  markTaskComplete: async (
    taskId: string,
    userId: string,
    completed: boolean,
    scheduledFor?: string
  ): Promise<Completion> => {
    const response = await api.post(`/api/tasks/${taskId}/complete`, {
      userId,
      completed,
      scheduledFor,
    });
    return response.data;
  },

  // Get task by ID
  getTaskById: async (taskId: string): Promise<Task> => {
    const response = await api.get(`/api/tasks/${taskId}`);
    return response.data;
  },

  // Get Google Calendar OAuth URL
  getGoogleAuthUrl: async (): Promise<{ authUrl: string }> => {
    const response = await api.get('/api/auth/google/url');
    return response.data;
  },
};

