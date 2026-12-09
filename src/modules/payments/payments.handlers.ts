import { getDb } from "@/db";
import type { AppContext } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import { getUserPayments } from "./payments.service";

export const getMyPaymentsHandler = async (c: AppContext) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const formattedResults = await getUserPayments(getDb(c.env), user.id);
  return c.json(formattedResults, 200);
};
