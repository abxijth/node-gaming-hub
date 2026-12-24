# UI rebuild

- [x] Research typography for professional gaming and entertainment sites. Select and document a display and body pairing with sources.
- [x] Initialize the official shadcn/ui registry workflow. Build a shared violet theme and adopt registry components across public and staff interfaces.
- [x] Align the venue catalogue and public copy with three PlayStation setups and one sim racing setup. Keep existing booking records valid and keep availability based on real equipment.
- [x] Remove Events and Gallery pages, route registrations, navigation links, and related page content.
- [x] Replace public navigation and footer. Follow the reference’s placement of left navigation and right actions; make the far-left logo the only Home control and keep the footer to a compact bar.
- [x] Rebuild Contact with venue details, hours, directions, and contact options.
- [x] Rebuild the homepage, equipment, membership, legal, and not-found pages with the new layout and components. Use venue photography only when authentic assets are available.
- [x] Rebuild booking and confirmation while preserving availability, quotes, reservations, membership, and payment flows.
- [x] Rebuild the admin shell and screens with shadcn/ui components. Preserve staff and owner permissions and operational workflows.
- [x] Verify desktop and mobile layouts, keyboard and focus behavior, removed routes, and booking and staff journeys. Keep the local preview open during the rebuild.

The existing API, database, and hosting remain the foundation for the rebuild.

## Typography

[BUCK’s VALORANT Champions identity](https://buck.co/work/valorant-champions) uses expressive display type for atmosphere, while [Riot’s VALORANT UI designers](https://littlegiantdesign.com/work/valorant) prioritize readability at a glance. For Node, [Barlow Condensed](https://fonts.google.com/specimen/Barlow+Condensed/about) brings the feel of trackside signage to large headings without resorting to a novelty gaming font. [Inter](https://fonts.google.com/specimen/Inter/about) handles navigation, forms, prices, and staff tables with a tall x-height and tabular numerals.

The local preview uses test data. On a live installation, apply the catalogue migration and configure session rates for the new equipment before enabling online reservations.
