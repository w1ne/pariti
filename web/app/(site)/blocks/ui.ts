// Class strings shared by the blocks (the site's buttons and brand mark).
const FOCUS =
  "focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";
const BTN = `inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${FOCUS}`;
const PRIMARY = "bg-primary text-primary-foreground shadow hover:bg-primary/90";

export const btn = {
  header: `${BTN} text-sm font-medium ${PRIMARY} h-10 rounded-md px-5`,
  cta: `${BTN} text-sm font-medium ${PRIMARY} rounded-md h-12 px-6`,
  hero: `${BTN} text-sm font-medium ${PRIMARY} h-10 rounded-md px-5`,
  chip: `${BTN} border border-input shadow-sm hover:bg-accent hover:text-accent-foreground h-8 px-3 rounded-full bg-card/70 text-xs font-normal`,
  tabActive: `${BTN} font-medium ${PRIMARY} h-8 rounded-md px-3 text-xs`,
  tabIdle: `${BTN} font-medium hover:bg-accent hover:text-accent-foreground h-8 rounded-md px-3 text-xs`,
  step: `${BTN} rounded-md text-sm font-medium hover:bg-accent hover:text-accent-foreground h-9 px-4 py-2 step-control`,
  send: `${BTN} text-sm font-medium ${PRIMARY} h-9 w-9 rounded-full shrink-0`,
  openOptions: `${BTN} font-medium border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground h-8 rounded-md px-3 mt-3 w-full text-xs`,
  back: `${BTN} font-medium hover:bg-accent hover:text-accent-foreground h-8 rounded-md px-3 text-xs`,
  pick: `${BTN} font-medium ${PRIMARY} h-8 rounded-md px-3 text-xs w-full mt-3`,
};
