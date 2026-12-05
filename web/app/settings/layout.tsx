import type { ReactNode } from "react";
import { SiteLook } from "../site-look";
import { WithClerk } from "../with-clerk";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <WithClerk>
      <SiteLook>{children}</SiteLook>
    </WithClerk>
  );
}
