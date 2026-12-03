import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { getAiUsageStats, resetAiUsageStats } from "@/services/aiUsageService";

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
      { success: false, error: "Falha ao carregar consumo de tokens da IA." },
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
      message: "Contador de consumo de tokens zerado.",
    });
  } catch (error) {
    console.error("DELETE /api/ai/usage error:", error);
    return NextResponse.json(
      { success: false, error: "Falha ao zerar contador de tokens." },
      { status: 500 }
    );
  }
}

