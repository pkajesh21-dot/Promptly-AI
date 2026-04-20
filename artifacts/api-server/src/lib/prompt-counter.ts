import fs from "fs";
import path from "path";

const COUNTER_FILE = path.join("/tmp", "promptly_prompt_count.json");

interface CounterStore {
  total: number;
}

function load(): CounterStore {
  try {
    return JSON.parse(fs.readFileSync(COUNTER_FILE, "utf-8")) as CounterStore;
  } catch {
    return { total: 0 };
  }
}

function save(store: CounterStore): void {
  try {
    fs.writeFileSync(COUNTER_FILE, JSON.stringify(store));
  } catch { /* non-fatal */ }
}

export function incrementPromptCount(): void {
  const store = load();
  store.total += 1;
  save(store);
}

export function getTotalPromptCount(): number {
  return load().total;
}
