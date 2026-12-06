# Editing the public site

Everything you read on the home page, the menu and the footer is in one file: `web/content/site.ts`.
The markup (one file per block) is in `web/app/(site)/blocks/`; you only open it to change a block's layout.

## Change words, links, lists

Open `web/content/site.ts`, find the text, change it, save. Examples: the hero lines are in `hero`, the pricing
line is `hero.pricing`, the cards of "You stay in charge" are `whyPariti.cards`, the example chats are
`chatDemo.window.tabs`, the scroll story is `howItWorks`. The WhatsApp link used by all buttons is `WA` at the top.
The page title and search/social description are `meta` at the bottom.

## Menu and footer

`header.menu` is the menu, used on every public page (home, /privacy, /talk).
Add an item: add a line `{ label: "Pricing", href: "/#pricing" }` to the list.
Use `/#some-id` for a block on the home page (it works from every page); give that block `id: "some-id"`.
Footer text and link: `footer`. The logo: `header.logo`.

## Add, remove, reorder a block

The home page is the list `page` at the bottom of `site.ts`:

    export const page: Block[] = [hero, trust, chatDemo, howItWorks, collective, whyPariti, footerCta];

- Reorder or remove: move or delete names in that list.
- Repeat a block: put it twice, or copy with changes: `{ ...whyPariti, id: "why-2", title: "Another title" }`
  (an `id` must be unique on the page).
- A new block type: add its content object with a `type` in `site.ts`, add it to the `Block` union, create
  `web/app/(site)/blocks/<name>.tsx`, and add one `case` for it in `web/app/(site)/page.tsx`.

## Languages

English is `site.ts`, at `/`. Each other language is `locales/<code>.ts` (the same shape, typed `Site`), at `/<code>`, listed in
`locales/index.ts`; the header's language menu lists them all. After an English text change, update each language
file too (`npx tsc --noEmit` catches missing fields, not untranslated ones). A language's buttons open WhatsApp through
`/wa?l=<code>` with its `greeting`, so Pariti answers in that language. Its QR code is `public/wa-qr-<code>.svg`
(`scripts/wa-qr.mjs`).

## Styles

`web/app/(site)/site.css` holds the site's styles. They apply only inside `.pariti-site`, which the header, footer and
home page add, so the app pages (/app, /settings, /admin) are not affected. The hero picture is `web/public/hero-art.webp`.
