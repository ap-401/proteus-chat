import { redirect } from "next/navigation";
import { ChatWorkspace } from "@/components/ChatWorkspace";
import { getServerSession } from "@/lib/auth/server";
import { config } from "@/lib/config";
import { toPublicModel } from "@/server/models/model";
import { getContainer } from "@/server/container";
import "@/styles/workspace.css";

export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const session = await getServerSession();
  if (!session) redirect("/sign-in");

  const { store, conversations, branding } = getContainer();
  const [models, conversationList, effectiveBrand] = await Promise.all([
    store.listAvailableModels(),
    conversations.list(session.orgId, session.user.id),
    branding.getEffective(session.orgId),
  ]);

  const defaultModelId = models.some((model) => model.id === config.AI_DEFAULT_MODEL)
    ? config.AI_DEFAULT_MODEL
    : models[0]?.id;

  return (
    <ChatWorkspace
      user={{ displayName: session.user.display_name, role: session.user.role }}
      models={models.map(toPublicModel)}
      defaultModelId={defaultModelId}
      initialConversations={conversationList}
      brand={effectiveBrand.brand}
      brandFallback={effectiveBrand.fallback}
    />
  );
}