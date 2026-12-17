import { redirect } from "next/navigation";
import { currentOwner } from "../../src/http/session";
import { Workspace } from "../components/workspace/workspace";
import "./learning.css";
import "./product.css";
import "./reader.css";

export default async function Learn({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string | string[] }>;
}) {
  if (!(await currentOwner())) redirect("/login");
  const { modo } = await searchParams;
  return (
    <Workspace
      urlEnabled={process.env.VOKAI_DISABLE_URLS !== "1"}
      entry={
        modo === "mazo" ? "create" : modo === "lectura" ? "readings" : "home"
      }
    />
  );
}
