import { handler } from "@/lib/api";
import { getCosts } from "@/lib/history";

export const GET = handler(async () => getCosts());
