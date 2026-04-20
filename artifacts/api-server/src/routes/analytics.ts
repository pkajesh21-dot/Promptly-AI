import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import fs from "fs";
import path from "path";
import { getTotalPromptCount } from "../lib/prompt-counter";

const router: IRouter = Router();

const USERS_FILE = path.join("/tmp", "promptly_users.json");
const ADMIN_EMAIL = "invisibilmails@gmail.com";

interface UserRecord {
  email: string;
  firstSeen: string;
  lastSeen: string;
}

interface UsersStore {
  users: Record<string, UserRecord>;
}

function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

function loadUsers(): UsersStore {
  try {
    return JSON.parse(fs.readFileSync(USERS_FILE, "utf-8")) as UsersStore;
  } catch {
    return { users: {} };
  }
}

function saveUsers(store: UsersStore): void {
  try {
    fs.writeFileSync(USERS_FILE, JSON.stringify(store));
  } catch { /* non-fatal */ }
}

async function verifyAdminToken(authHeader: string | undefined): Promise<boolean> {
  if (!authHeader?.startsWith("Bearer ")) return false;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return false;

  const firebaseApiKey = process.env.VITE_FIREBASE_API_KEY;
  if (!firebaseApiKey) return false;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseApiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return false;
    const data = await res.json() as { users?: Array<{ email?: string; emailVerified?: boolean }> };
    const user = data.users?.[0];
    return user?.email === ADMIN_EMAIL && user?.emailVerified === true;
  } catch {
    return false;
  }
}

async function adminGuard(req: Request, res: Response, next: NextFunction): Promise<void> {
  const ok = await verifyAdminToken(req.headers.authorization);
  if (!ok) {
    res.status(403).json({ error: "Forbidden: admin access only." });
    return;
  }
  next();
}

// ── POST /api/user/ping — register/refresh a signed-in user ──────────────────
// No auth required; uid + email come from the client's Firebase session.
// We trust the uid only for counting purposes — no sensitive data is stored.
router.post("/user/ping", (req, res) => {
  const { uid, email } = req.body as { uid?: string; email?: string };

  if (!uid || typeof uid !== "string" || uid.length > 128) {
    res.status(400).json({ error: "Missing or invalid uid" });
    return;
  }

  const today = todayUTC();
  const store = loadUsers();

  const existing = store.users[uid];
  store.users[uid] = {
    email: (typeof email === "string" && email) ? email : (existing?.email ?? ""),
    firstSeen: existing?.firstSeen ?? today,
    lastSeen: today,
  };

  saveUsers(store);
  res.json({ ok: true });
});

// ── GET /api/admin/analytics — admin-only stats ───────────────────────────────
router.get("/admin/analytics", adminGuard, (_req, res) => {
  const store = loadUsers();
  const today = todayUTC();

  const allUsers = Object.values(store.users);
  const totalUsers = allUsers.length;
  const dailyActiveUsers = allUsers.filter(u => u.lastSeen === today).length;

  const totalPromptsGenerated = getTotalPromptCount();

  res.json({
    totalUsers,
    dailyActiveUsers,
    totalPromptsGenerated,
    asOf: new Date().toISOString(),
  });
});

export default router;
