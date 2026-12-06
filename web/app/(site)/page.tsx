import { site } from "@/content/site";
import { Home, homeMetadata } from "./blocks/home";

// The English home page. The blocks and their order are in content/site.ts.
export const metadata = homeMetadata(site);

export default function Page() {
  return <Home site={site} />;
}
