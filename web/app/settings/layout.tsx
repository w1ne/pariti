import type { ReactNode } from "react";
import { SiteLook } from "../site-look";
import { WithClerk } from "../with-clerk";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    // The site look outside Clerk, so the account bar above the page is in the same look.
    <SiteLook>
      <WithClerk>{children}</WithClerk>
    </SiteLook>
  );
}
