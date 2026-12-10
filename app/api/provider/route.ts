import {
  checkModel,
  localModel,
  modelName,
} from "../../../src/providers/local-model";
export async function GET() {
  return Response.json({
    id: localModel.id,
    model: modelName(),
    capabilities: localModel.capabilities,
    billingMode: localModel.billingMode,
    connected: await checkModel().catch(() => false),
  });
}
