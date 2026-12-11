import { Workspace } from "./workspace";

export default function Home() {
  return <Workspace urlEnabled={process.env.VOKAI_DISABLE_URLS !== "1"} />;
}

export const dynamic = "force-dynamic";
