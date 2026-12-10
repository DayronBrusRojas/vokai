import { Workspace } from "./workspace";
export default function Home() {
  return (
    <Workspace urlEnabled={Boolean(process.env.VOKAI_ARTICLE_HOSTS?.trim())} />
  );
}
export const dynamic = "force-dynamic";
