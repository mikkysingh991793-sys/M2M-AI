import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  ListTodo,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  createTask,
  createTaskList,
  deleteTask,
  listTaskLists,
  listTasks,
  updateTaskStatus,
  type TaskItem,
  type TaskListItem,
} from '../../lib/googleWorkspaceApi';
import type { WorkspaceConfirmRequest } from './WorkspaceConfirmModal';

interface TasksTabProps {
  accessToken: string;
  onUnauthorized: () => void;
  requestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function TasksTab({
  accessToken,
  onUnauthorized,
  requestConfirm,
  onNotify,
}: TasksTabProps) {
  const [taskLists, setTaskLists] = useState<TaskListItem[]>([]);
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loadingLists, setLoadingLists] = useState(false);
  const [loadingTasks, setLoadingTasks] = useState(false);

  const [newListOpen, setNewListOpen] = useState(false);
  const [newListTitle, setNewListTitle] = useState('');

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [newTaskNotes, setNewTaskNotes] = useState('');

  const loadLists = useCallback(async () => {
    setLoadingLists(true);
    try {
      const lists = await listTaskLists(accessToken, onUnauthorized);
      setTaskLists(lists);
      if (lists.length > 0 && !selectedListId) {
        setSelectedListId(lists[0].id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load Google Task lists.', 'error');
    } finally {
      setLoadingLists(false);
    }
  }, [accessToken, onUnauthorized, onNotify, selectedListId]);

  useEffect(() => {
    void loadLists();
  }, [loadLists]);

  const loadTasksForList = useCallback(
    async (listId: string) => {
      setLoadingTasks(true);
      try {
        const items = await listTasks(accessToken, listId, onUnauthorized);
        setTasks(items);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Unable to load tasks.', 'error');
      } finally {
        setLoadingTasks(false);
      }
    },
    [accessToken, onUnauthorized, onNotify]
  );

  useEffect(() => {
    if (selectedListId) {
      void loadTasksForList(selectedListId);
    }
  }, [selectedListId, loadTasksForList]);

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newListTitle.trim();
    if (!clean) return;
    requestConfirm({
      title: 'Create Google Task List',
      description: 'Add a new task list to your Google Tasks account.',
      targetLabel: clean,
      confirmLabel: 'Create List',
      onConfirm: async () => {
        const created = await createTaskList(accessToken, clean, onUnauthorized);
        setNewListTitle('');
        setNewListOpen(false);
        onNotify(`Created task list "${created.title}".`);
        await loadLists();
        setSelectedListId(created.id);
      },
    });
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedListId || !newTaskTitle.trim()) return;
    const activeList = taskLists.find((l) => l.id === selectedListId);
    requestConfirm({
      title: 'Create Google Task',
      description: `Add this task to "${activeList?.title || 'Task List'}".`,
      targetLabel: newTaskTitle.trim(),
      confirmLabel: 'Add Task',
      onConfirm: async () => {
        await createTask(
          accessToken,
          selectedListId,
          {
            title: newTaskTitle,
            dueDate: newTaskDue || undefined,
            notes: newTaskNotes || undefined,
          },
          onUnauthorized
        );
        setNewTaskTitle('');
        setNewTaskDue('');
        setNewTaskNotes('');
        onNotify('Task added to Google Tasks.');
        await loadTasksForList(selectedListId);
      },
    });
  };

  const handleToggleTask = (task: TaskItem) => {
    if (!selectedListId) return;
    const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
    requestConfirm({
      title: nextStatus === 'completed' ? 'Mark Task Complete' : 'Reopen Task',
      description:
        nextStatus === 'completed'
          ? 'Mark this task as completed in Google Tasks.'
          : 'Reopen this task as active in Google Tasks.',
      targetLabel: task.title,
      confirmLabel: nextStatus === 'completed' ? 'Mark Completed' : 'Reopen Task',
      onConfirm: async () => {
        await updateTaskStatus(
          accessToken,
          selectedListId,
          task.id,
          nextStatus,
          onUnauthorized
        );
        onNotify(
          nextStatus === 'completed'
            ? `Completed "${task.title}".`
            : `Reopened "${task.title}".`
        );
        await loadTasksForList(selectedListId);
      },
    });
  };

  const handleDeleteTask = (task: TaskItem) => {
    if (!selectedListId) return;
    requestConfirm({
      title: 'Delete Google Task',
      description: 'Permanently delete this task from Google Tasks.',
      targetLabel: task.title,
      confirmLabel: 'Delete Task',
      destructive: true,
      onConfirm: async () => {
        await deleteTask(accessToken, selectedListId, task.id, onUnauthorized);
        onNotify(`Deleted task "${task.title}".`);
        await loadTasksForList(selectedListId);
      },
    });
  };

  const activeList = taskLists.find((l) => l.id === selectedListId);
  const openCount = tasks.filter((t) => t.status !== 'completed').length;
  const doneCount = tasks.filter((t) => t.status === 'completed').length;

  return (
    <div className="grid lg:grid-cols-12 gap-5">
      {/* Task Lists Sidebar */}
      <div className="lg:col-span-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            Task Lists
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadLists()}
              disabled={loadingLists}
              aria-label="Refresh task lists"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLists ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setNewListOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New List</span>
            </button>
          </div>
        </div>

        {newListOpen && (
          <form
            onSubmit={handleCreateList}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
          >
            <input
              type="text"
              value={newListTitle}
              onChange={(e) => setNewListTitle(e.target.value)}
              placeholder="List title (e.g. Launch Checklist)"
              required
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewListOpen(false)}
                className="px-2.5 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1 text-xs rounded-md bg-blue-700 text-white font-semibold"
              >
                Create
              </button>
            </div>
          </form>
        )}

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {loadingLists && taskLists.length === 0 ? (
            <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading task lists...</span>
            </div>
          ) : taskLists.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">No task lists found.</p>
          ) : (
            taskLists.map((list) => {
              const active = list.id === selectedListId;
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => setSelectedListId(list.id)}
                  className={`w-full text-left px-3.5 py-3 flex items-center gap-2.5 transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <ListTodo className="w-4 h-4 shrink-0" />
                  <span className="text-xs truncate">{list.title}</span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Tasks List & Create Form */}
      <div className="lg:col-span-8 space-y-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {activeList?.title || 'Tasks'}
            </h3>
            <p className="text-xs font-mono tabular-nums text-slate-500">
              {openCount} open · {doneCount} completed
            </p>
          </div>
          {selectedListId && (
            <button
              type="button"
              onClick={() => void loadTasksForList(selectedListId)}
              disabled={loadingTasks}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTasks ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {/* New Task Form */}
        {selectedListId && (
          <form
            onSubmit={handleCreateTask}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
          >
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  New Task Title
                </label>
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="What needs to be done?"
                  required
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Due Date (Optional)
                </label>
                <input
                  type="date"
                  value={newTaskDue}
                  onChange={(e) => setNewTaskDue(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1">
                <input
                  type="text"
                  value={newTaskNotes}
                  onChange={(e) => setNewTaskNotes(e.target.value)}
                  placeholder="Optional notes or details..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Add Task
              </button>
            </div>
          </form>
        )}

        {/* Tasks List */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {loadingTasks ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading tasks...</span>
            </div>
          ) : tasks.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              No tasks in this list yet.
            </p>
          ) : (
            tasks.map((task) => {
              const completed = task.status === 'completed';
              return (
                <div
                  key={task.id}
                  className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleToggleTask(task)}
                      className="mt-0.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 shrink-0"
                      aria-label={completed ? 'Reopen task' : 'Complete task'}
                    >
                      {completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Circle className="w-4 h-4" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-medium ${
                          completed
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {task.title}
                      </p>
                      {task.notes && (
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 whitespace-pre-wrap">
                          {task.notes}
                        </p>
                      )}
                      {task.due && (
                        <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                          Due: {task.due.slice(0, 10)}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteTask(task)}
                    aria-label={`Delete ${task.title}`}
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
