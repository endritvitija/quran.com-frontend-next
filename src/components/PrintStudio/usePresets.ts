import { useState, useEffect } from 'react';

import { checkSettings, traditionalFields, defaults, presets, Settings } from './engine/settings';

export function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const storageKey = 'quran-print-v1';
const initial = Object.keys(presets)[0];
function upgrade(value: Settings) {
  const settings = { ...traditionalFields, ...value };
  checkSettings(settings);
  return settings;
}
function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (saved) {
      if (!saved.v2Defaults) {
        saved.value.arabic = defaults.arabic;
        saved.value.latin = defaults.latin;
      }
      saved.value = upgrade(saved.value);
      Object.keys(saved.custom).forEach((key) => {
        saved.custom[key] = upgrade(saved.custom[key]);
      });
      return saved as { name: string; value: Settings; custom: Record<string, Settings> };
    }
  } catch {
    return { name: initial, value: defaults, custom: {} };
  }
  return { name: initial, value: defaults, custom: {} };
}
export function usePresets() {
  const [state, set] = useState(read);
  const [past, back] = useState<Settings[]>([]);
  const [future, ahead] = useState<Settings[]>([]);
  const { name, value: s, custom } = state;
  const list: Record<string, Settings> = { ...presets, ...custom };
  useEffect(() => {
    try {
      checkSettings(state.value);
      localStorage.setItem(storageKey, JSON.stringify({ ...state, v2Defaults: true }));
    } catch {
      /* Keep the last valid save during edits or when storage is disabled. */
    }
  }, [state]);
  const edit = (patch: Partial<Settings>) => {
    back([...past.slice(-49), s]);
    ahead([]);
    set({ ...state, value: { ...s, ...patch } });
  };
  const select = (key: string) => {
    set({ ...state, name: key, value: list[key] });
    back([]);
    ahead([]);
  };
  const undo = () => {
    if (past.length) {
      set({ ...state, value: past[past.length - 1] });
      ahead([s, ...future]);
      back(past.slice(0, -1));
    }
  };
  const redo = () => {
    if (future.length) {
      set({ ...state, value: future[0] });
      ahead(future.slice(1));
      back([...past, s]);
    }
  };
  const save = (action = 'Save') => {
    try {
      checkSettings(s);
      const key =
        action === 'Save' && custom[name]
          ? name
          : window.prompt(`${action} preset`, action === 'Rename' ? name : `${name} copy`)?.trim();
      if (!key || (key === name && action === 'Rename')) return;
      if (key in list && !(key === name && action === 'Save')) {
        throw Error('Please choose a unique preset name.');
      }
      const items = { ...custom, [key]: s };
      if (action === 'Rename') delete items[name];
      set({ ...state, custom: items, name: key });
    } catch (e) {
      window.alert((e as Error).message);
    }
  };
  const remove = () => {
    if (!custom[name] || !window.confirm(`Delete ${name}?`)) return;
    const items = { ...custom };
    delete items[name];
    back([]);
    ahead([]);
    set({ custom: items, name: initial, value: defaults });
  };
  const restore = async (file?: File) => {
    if (!file) return;
    try {
      const value = JSON.parse(await file.text());
      edit(upgrade(value));
    } catch (e) {
      window.alert((e as Error).message);
    }
  };
  return {
    s,
    list,
    name,
    custom,
    edit,
    select,
    save,
    remove,
    restore,
    undo,
    redo,
    canUndo: !!past.length,
    canRedo: !!future.length,
  };
}
export type Store = ReturnType<typeof usePresets>;
