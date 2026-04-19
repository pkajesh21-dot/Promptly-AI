import { useState, useEffect } from "react";
import { auth, onAuthStateChanged, type User } from "@/lib/firebase";

const ADMIN_EMAIL = "invisibilmails@gmail.com";

export interface AuthState {
  user: User | null;
  loading: boolean;
  isAdmin: boolean;
}

async function pingUserActivity(user: User): Promise<void> {
  try {
    await fetch("/api/user/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid: user.uid, email: user.email ?? "" }),
    });
  } catch {
    // non-fatal — analytics ping should never break the app
  }
}

export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      if (u) {
        pingUserActivity(u);
      }
    });
    return unsubscribe;
  }, []);

  const isAdmin = user?.email === ADMIN_EMAIL;

  return { user, loading, isAdmin };
}
