import { api } from "@/server/api";
import { health } from "@/server/services/overview";

export const GET = api({ public: true }, health);
