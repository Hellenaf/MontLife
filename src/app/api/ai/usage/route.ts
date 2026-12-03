import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import {
  getAiUsageStats,
  resetAiUsageStats,
  updateAiBillingConfig,
} from "@/services/aiUsageService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getSessionUser(req);
    if (!session?.userId) {
      return NextResponse.json(
        { success: false, error: "Não autorizado." },
        { status: 401 }
      );
    }

    const usage = await getAiUsageStats(session.userId);
    return NextResponse.json({ success: true, usage });
  } catch (error) {
    console.error("GET /api/ai/usage error:", error);
    return NextResponse.json(
      { success: false, error: "Falha ao carregar métricas e custos da IA." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSessionUser(req);
    if (!session?.userId) {
      return NextResponse.json(
        { success: false, error: "Não autorizado." },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const usage = await updateAiBillingConfig(session.userId, {
      monthly_budget_brl:
        typeof body.monthly_budget_brl === "number"
          ? body.monthly_budget_brl
          : undefined,
      usd_to_brl_rate:
        typeof body.usd_to_brl_rate === "number" ? body.usd_to_brl_rate : undefined,
      prepaid_balance_brl:
        typeof body.prepaid_balance_brl === "number"
          ? body.prepaid_balance_brl
          : undefined,
      add_prepaid_topup_brl:
        typeof body.add_prepaid_topup_brl === "number"
          ? body.add_prepaid_topup_brl
          : undefined,
      topup_date:
        typeof body.topup_date === "string" ? body.topup_date : undefined,
      topup_description:
        typeof body.topup_description === "string"
          ? body.topup_description
          : undefined,
      topup_reference:
        typeof body.topup_reference === "string"
          ? body.topup_reference
          : undefined,
      tier_label:
        typeof body.tier_label === "string" ? body.tier_label : undefined,
    });

    return NextResponse.json({
      success: true,
      usage,
      message: "Configurações financeiras da IA atualizadas.",
    });
  } catch (error) {
    console.error("PATCH /api/ai/usage error:", error);
    return NextResponse.json(
      { success: false, error: "Falha ao salvar orçamento/saldo da IA." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSessionUser(req);
    if (!session?.userId) {
      return NextResponse.json(
        { success: false, error: "Não autorizado." },
        { status: 401 }
      );
    }

    const usage = await resetAiUsageStats(session.userId);
    return NextResponse.json({
      success: true,
      usage,
      message: "Contadores de consumo zerados (orçamento e saldo preservados).",
    });
  } catch (error) {
    console.error("DELETE /api/ai/usage error:", error);
    return NextResponse.json(
      { success: false, error: "Falha ao zerar contador de tokens." },
      { status: 500 }
    );
  }
}
