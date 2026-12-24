'use client';

import { useEffect, useState } from 'react';
import { apiService, StructureArea, Task } from '@/lib/api';
import { useConfirm } from './ConfirmDialog';

interface TaskManagerProps {
  tasks: Task[];
  currentUserId: string;
  partnerUserId: string;
  /** Server user 1: personal categories are "zen" for them, "li" for the other. */
  zenUserId: string;
  onTaskCreated?: () => void;
  onTaskUpdated?: () => void;
  onTaskDeleted?: () => void;
}

// The API's own reason, e.g. "pick at least one weekday", when there is one.
const serverMessage = (error: unknown) => {
  const msg = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
  return msg ? `: ${msg}` : '';
};

export default function TaskManager({
  tasks,
  currentUserId,
  partnerUserId,
  zenUserId,
  onTaskCreated,
  onTaskUpdated,
  onTaskDeleted,
}: TaskManagerProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(false);
  const { confirm, dialog } = useConfirm();
  const [structure, setStructure] = useState<StructureArea[]>([]);
  const [newCategory, setNewCategory] = useState<string | null>(null); // null: picking from the list

  const loadStructure = () => apiService.getStructure().then(setStructure).catch(() => {});
  useEffect(() => { loadStructure(); }, []);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    type: 'daily',
    time: '09:00',
    days: [] as number[],
    date: '',
    startDate: '',
    endDate: '',
    assignedTo: 'both' as 'me' | 'partner' | 'both',
    area: '',
  });

  // Daily and some-days tasks can run between two dates; empty means from
  // today (or when it was made) and for good.
  const repeats = ['daily', 'weekly', 'custom'].includes(formData.type);
  const fmtDay = (key?: string) => (key
    ? new Date(`${key}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
    : '');

  // Categories follow who does the task: shared for both, else that person's.
  const ownerOf = (who: 'me' | 'partner' | 'both') => {
    if (who === 'both') return 'lizen';
    const id = who === 'me' ? currentUserId : partnerUserId;
    return id === zenUserId ? 'zen' : 'li';
  };
  const categories = structure.filter((a) => a.owner === ownerOf(formData.assignedTo)).map((a) => a.area);
  if (formData.area && !categories.includes(formData.area)) categories.push(formData.area);
  const chosenArea = () => (newCategory !== null ? newCategory.replace(/\s+/g, ' ').trim() : formData.area);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Build assignedTo array
      let assignedTo: string[] = [];
      if (formData.assignedTo === 'me') {
        assignedTo = [currentUserId];
      } else if (formData.assignedTo === 'partner') {
        assignedTo = [partnerUserId];
      } else {
        assignedTo = [currentUserId, partnerUserId];
      }

      // Build schedule object
      const schedule: any = {};
      if (formData.type !== 'flexible') {
        schedule.time = formData.time;
      }
      if (formData.type === 'weekly' || formData.type === 'custom') {
        schedule.days = formData.days;
      }
      if (formData.type === 'one-time') {
        schedule.date = formData.date;
      }

      await apiService.createTask({
        name: formData.name.trim(),
        description: formData.description,
        type: formData.type,
        schedule,
        createdBy: currentUserId,
        assignedTo,
        xpReward: 10,
        area: chosenArea(),
        ...(repeats && formData.startDate ? { startDate: formData.startDate } : {}),
        ...(repeats && formData.endDate ? { endDate: formData.endDate } : {}),
      });
      setNewCategory(null);
      loadStructure();

      // Reset form
      setFormData({
        name: '',
        description: '',
        type: 'daily',
        time: '09:00',
        days: [],
        date: '',
        startDate: '',
        endDate: '',
        assignedTo: 'both',
        area: '',
      });
      setShowCreateForm(false);

      if (onTaskCreated) onTaskCreated();
    } catch (error) {
      console.error('Error creating task:', error);
      alert(`Failed to create task${serverMessage(error)}`);
    } finally {
      setLoading(false);
    }
  };

  // What the edit form would change, in words, for the confirmation.
  const describeChanges = (task: Task) => {
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const who = (ids?: string[]) => (!ids || ids.length !== 1 ? 'Both' : ids[0] === currentUserId ? 'Me' : 'Partner');
    const whoLabel = { me: 'Me', partner: 'Partner', both: 'Both' }[formData.assignedTo];
    const changes: string[] = [];
    if (formData.name !== task.name) changes.push(`Name: “${task.name}” → “${formData.name}”`);
    if (formData.description !== (task.description || '')) changes.push('Description changed');
    if (formData.type !== 'flexible' && formData.time !== (task.schedule?.time || '')) changes.push(`Time: ${task.schedule?.time || '—'} → ${formData.time}`);
    if ((formData.type === 'weekly' || formData.type === 'custom')
      && formData.days.join() !== (task.schedule?.days || []).join()) {
      changes.push(`Days: ${(task.schedule?.days || []).map((d) => dayNames[d]).join(', ') || '—'} → ${formData.days.map((d) => dayNames[d]).join(', ')}`);
    }
    if (formData.type === 'one-time' && formData.date !== String(task.schedule?.date || '').slice(0, 10)) changes.push(`Date → ${formData.date}`);
    if (repeats && formData.startDate !== (task.startDate || '')) {
      changes.push(`Starts: ${fmtDay(task.startDate) || 'when it was made'} → ${fmtDay(formData.startDate) || 'when it was made'}`);
    }
    if (repeats && formData.endDate !== (task.endDate || '')) {
      changes.push(`Ends: ${fmtDay(task.endDate) || 'never'} → ${fmtDay(formData.endDate) || 'never'}`);
    }
    if (whoLabel !== who(task.assignedTo)) changes.push(`Who: ${who(task.assignedTo)} → ${whoLabel}`);
    if (chosenArea() !== (task.area || '')) changes.push(`Category: ${task.area || 'none'} → ${chosenArea() || 'none'}${newCategory !== null ? ' (new)' : ''}`);
    return changes;
  };

  const handleUpdateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;

    const changes = describeChanges(editingTask);
    if (!changes.length) {
      setEditingTask(null);
      return;
    }
    const ok = await confirm({
      title: `Save changes to “${editingTask.name}”?`,
      body: (
        <>
          <ul className="list-disc pl-5 space-y-1">{changes.map((c) => <li key={c}>{c}</li>)}</ul>
          <p className="mt-3">Past days keep their history; the change applies from today.</p>
        </>
      ),
      confirmLabel: 'Save changes',
    });
    if (!ok) return;

    setLoading(true);

    try {
      // Build assignedTo array
      let assignedTo: string[] = [];
      if (formData.assignedTo === 'me') {
        assignedTo = [currentUserId];
      } else if (formData.assignedTo === 'partner') {
        assignedTo = [partnerUserId];
      } else {
        assignedTo = [currentUserId, partnerUserId];
      }

      // Build schedule object
      const schedule: any = {};
      if (formData.type !== 'flexible') {
        schedule.time = formData.time;
      }
      if (formData.type === 'weekly' || formData.type === 'custom') {
        schedule.days = formData.days;
      }
      if (formData.type === 'one-time') {
        schedule.date = formData.date;
      }

      await apiService.updateTask(editingTask._id, {
        name: formData.name.trim(),
        description: formData.description,
        schedule,
        assignedTo,
        area: chosenArea(),
        ...(repeats ? { startDate: formData.startDate, endDate: formData.endDate } : {}),
      });

      setEditingTask(null);
      setNewCategory(null);
      loadStructure();
      if (onTaskUpdated) onTaskUpdated();
    } catch (error) {
      console.error('Error updating task:', error);
      alert(`Failed to update task${serverMessage(error)}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    const task = tasks.find((t) => t._id === taskId);
    const ok = await confirm({
      title: `Delete “${task?.name ?? 'this task'}”?`,
      body: 'Past days keep their history. Today’s unanswered copy stops counting, and it won’t come back.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;

    setLoading(true);

    try {
      await apiService.deleteTask(taskId);
      if (onTaskDeleted) onTaskDeleted();
    } catch (error) {
      console.error('Error deleting task:', error);
      alert('Failed to delete task');
    } finally {
      setLoading(false);
    }
  };

  const startEditing = (task: Task) => {
    setEditingTask(task);

    // Determine assignedTo
    let assignedTo: 'me' | 'partner' | 'both' = 'both';
    if (task.assignedTo?.length === 1) {
      assignedTo = task.assignedTo[0] === currentUserId ? 'me' : 'partner';
    }

    setFormData({
      name: task.name,
      description: task.description || '',
      type: task.type,
      time: task.schedule?.time || '09:00',
      days: task.schedule?.days || [],
      date: task.schedule?.date ? String(task.schedule.date).slice(0, 10) : '',
      startDate: task.startDate || '',
      endDate: task.endDate || '',
      assignedTo,
      area: task.area || '',
    });
    setNewCategory(null);
  };

  const toggleDay = (day: number) => {
    setFormData((prev) => ({
      ...prev,
      days: prev.days.includes(day)
        ? prev.days.filter((d) => d !== day)
        : [...prev.days, day].sort(),
    }));
  };

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  return (
    <div className="space-y-4">
      {dialog}
      {/* Create Task Button */}
      {!showCreateForm && !editingTask && (
        <button
          onClick={() => setShowCreateForm(true)}
          className="w-full bg-blue-500 hover:bg-blue-600 text-white font-semibold py-3 px-4 rounded-lg transition-colors"
        >
          ➕ Create New Task
        </button>
      )}

      {/* Create/Edit Form */}
      {(showCreateForm || editingTask) && (
        <form
          onSubmit={editingTask ? handleUpdateTask : handleCreateTask}
          className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-md space-y-4"
        >
          <h3 className="text-xl font-bold mb-4">
            {editingTask ? '✏️ Edit Task' : '➕ Create New Task'}
          </h3>

          {/* Task Name */}
          <div>
            <label className="block text-sm font-medium mb-1">Task Name *</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g., Morning Prayer"
              required
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md dark:bg-gray-700"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium mb-1">Description</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Optional details about the task"
              rows={2}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md dark:bg-gray-700"
            />
          </div>

          {/* Task Type */}
          <div>
            <label className="block text-sm font-medium mb-1">Task Type *</label>
            <select
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              disabled={!!editingTask}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md dark:bg-gray-700"
            >
              <option value="daily">📅 Daily</option>
              <option value="weekly">📆 Weekly</option>
              <option value="custom">🗓️ Custom</option>
              <option value="one-time">📌 One-time</option>
              <option value="flexible">🔄 Flexible</option>
            </select>
          </div>

          {/* Time (for non-flexible tasks) */}
          {formData.type !== 'flexible' && (
            <div>
              <label className="block text-sm font-medium mb-1">Time *</label>
              <input
                type="time"
                value={formData.time}
                onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                required
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md dark:bg-gray-700"
              />
            </div>
          )}

          {/* Days (for weekly/custom) */}
          {(formData.type === 'weekly' || formData.type === 'custom') && (
            <div>
              <label className="block text-sm font-medium mb-2">Days *</label>
              <div className="flex flex-wrap gap-2">
                {dayNames.map((day, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => toggleDay(index)}
                    className={`px-3 py-1 rounded-md font-medium transition-colors ${
                      formData.days.includes(index)
                        ? 'bg-blue-500 text-white'
                        : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Date (for one-time) */}
          {formData.type === 'one-time' && (
            <div>
              <label className="block text-sm font-medium mb-1">Date *</label>
              <input
                type="date"
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                required
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md dark:bg-gray-700"
              />
            </div>
          )}

          {/* From / until (for repeating tasks) */}
          {repeats && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Starts on</label>
                <input
                  type="date"
                  value={formData.startDate}
                  onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md dark:bg-gray-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Ends on</label>
                <input
                  type="date"
                  value={formData.endDate}
                  min={formData.startDate || undefined}
                  onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md dark:bg-gray-700"
                />
              </div>
              <p className="col-span-2 text-xs text-gray-500">
                Optional. Leave “Ends on” empty to repeat for good; with a date the task stops after that day
                and tidies itself away.
              </p>
            </div>
          )}

          {/* Assigned To */}
          <div>
            <label className="block text-sm font-medium mb-1">Assigned To *</label>
            <select
              value={formData.assignedTo}
              onChange={(e) =>
                setFormData({ ...formData, assignedTo: e.target.value as any, area: '' })
              }
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md dark:bg-gray-700"
            >
              <option value="me">👤 Just Me</option>
              <option value="partner">👥 Just Partner</option>
              <option value="both">👫 Both of Us</option>
            </select>
          </div>

          {/* Category */}
          <div>
            <label className="block text-sm font-medium mb-1">
              Category <span className="font-normal text-gray-500">
                ({formData.assignedTo === 'both' ? 'shared' : formData.assignedTo === 'me' ? 'your' : 'partner’s'} list, optional)
              </span>
            </label>
            {newCategory === null ? (
              <select
                value={formData.area}
                onChange={(e) => {
                  if (e.target.value === '__new__') setNewCategory('');
                  else setFormData({ ...formData, area: e.target.value });
                }}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md dark:bg-gray-700"
              >
                <option value="">No category</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value="__new__">＋ New category…</option>
              </select>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  maxLength={40}
                  autoFocus
                  placeholder="New category name"
                  className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md dark:bg-gray-700"
                />
                <button
                  type="button"
                  onClick={() => setNewCategory(null)}
                  className="px-3 py-2 rounded-md bg-gray-200 dark:bg-gray-600 text-sm"
                >
                  Pick from list
                </button>
              </div>
            )}
            {newCategory !== null && (
              <p className="mt-1 text-xs text-gray-500">It is added to the list when you save the task.</p>
            )}
          </div>

          {/* Form Actions */}
          <div className="flex gap-2 pt-4">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 bg-green-500 hover:bg-green-600 text-white font-semibold py-2 px-4 rounded-md transition-colors disabled:opacity-50"
            >
              {loading ? 'Saving...' : editingTask ? 'Update Task' : 'Create Task'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setEditingTask(null);
                setNewCategory(null);
              }}
              className="flex-1 bg-gray-300 hover:bg-gray-400 dark:bg-gray-600 dark:hover:bg-gray-700 text-gray-800 dark:text-white font-semibold py-2 px-4 rounded-md transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Task List */}
      {!showCreateForm && !editingTask && (
        <div className="space-y-2">
          {tasks.map((task) => (
            <div
              key={task._id}
              className="bg-white dark:bg-gray-800 p-4 rounded-lg shadow-md flex items-center justify-between"
            >
              <div className="flex-1">
                <h4 className="font-semibold text-lg">{task.name}</h4>
                {task.description && (
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {task.description}
                  </p>
                )}
                <div className="flex gap-4 mt-2 text-xs text-gray-500">
                  <span>📋 {task.type}</span>
                  {task.area && <span>🗂 {task.area}</span>}
                  {task.schedule?.time && <span>⏰ {task.schedule.time}</span>}
                  {task.schedule?.days && (
                    <span>
                      📅 {task.schedule.days.map((d) => dayNames[d]).join(', ')}
                    </span>
                  )}
                  {(task.startDate || task.endDate) && ['daily', 'weekly', 'custom'].includes(task.type) && (
                    <span>
                      🗓 {task.endDate
                        ? `${fmtDay(task.startDate) || 'now'} → ${fmtDay(task.endDate)}`
                        : `from ${fmtDay(task.startDate)}`}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => startEditing(task)}
                  className="bg-blue-500 hover:bg-blue-600 text-white px-3 py-1 rounded text-sm transition-colors"
                >
                  ✏️ Edit
                </button>
                <button
                  onClick={() => handleDeleteTask(task._id)}
                  className="bg-red-500 hover:bg-red-600 text-white px-3 py-1 rounded text-sm transition-colors"
                  disabled={loading}
                >
                  🗑️ Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
