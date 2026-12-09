import { eq } from "drizzle-orm";
import type { DbClient } from "@/db";
import { users } from "@/db/schema";

export const updateUserRole = async (
  db: DbClient,
  userId: string,
  role: "tenant" | "landlord",
) => {
  await db.update(users).set({ role }).where(eq(users.id, userId));
  return role;
};
