import { withUser } from "@/lib/api/http";
import { getMonthlyBudgetStatus, getTtsMonthlyUsage } from "@/lib/ai/budget";

/** État du budget mensuel (`MONTHLY_BUDGET_EUR`) et des paliers gratuits TTS. */
export async function GET() {
  return withUser(async () => {
    const [budget, tts] = await Promise.all([getMonthlyBudgetStatus(), getTtsMonthlyUsage()]);
    return Response.json({ budget, tts });
  });
}
