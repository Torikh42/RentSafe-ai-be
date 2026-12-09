import type { DbClient } from "@/db";
import { updateUserRole } from "./users.repository";

export class UsersService {
  constructor(private db: DbClient) {}

  async updateRole(userId: string, role: "tenant" | "landlord") {
    return updateUserRole(this.db, userId, role);
  }
}
