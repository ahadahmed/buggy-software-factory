import { connection } from "next/server";
import { databaseResponse } from "@/lib/storage/server/routes";

export async function GET() {
  // Read at request time, never at build time.
  await connection();
  return databaseResponse();
}
