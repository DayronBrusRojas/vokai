import { redirect } from "next/navigation";
import { currentOwner } from "../src/http/session";
import { VokaiStory } from "./components/landing/vokai-story";
import "./story.css";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ edicion?: string }>;
}) {
  if (!(await currentOwner())) redirect("/login");
  if (
    process.env.NODE_ENV === "development" &&
    (await searchParams).edicion === "archivo"
  ) {
    const { default: Archive } = await import("./landing-archive");
    return <Archive searchParams={searchParams} />;
  }
  return <VokaiStory urlEnabled={process.env.VOKAI_DISABLE_URLS !== "1"} />;
}
