import { redirect } from "next/navigation";
import { currentOwner } from "../../src/http/session";
import { PreferenceProvider } from "../../src/modules/preferences";
import { preferenceSnapshot } from "../../src/modules/preferences/server";
import { Workspace } from "../components/workspace/workspace";
import "./learning.css";
import "./product.css";
import "./reader.css";

export default async function Learn({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string | string[] }>;
}) {
  const owner = await currentOwner();
  if (!owner) redirect("/login");
  const snapshot = await preferenceSnapshot(owner);
  const { modo } = await searchParams;
  return (
    <PreferenceProvider key={owner} {...snapshot}>
      <Workspace
        urlEnabled={process.env.VOKAI_DISABLE_URLS !== "1"}
        entry={
          modo === "mazo" ? "create" : modo === "lectura" ? "readings" : "home"
        }
      />
    </PreferenceProvider>
  );
}
