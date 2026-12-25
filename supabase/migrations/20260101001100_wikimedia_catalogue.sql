alter table games
  add column wikidata_id text check (wikidata_id ~ '^Q[1-9][0-9]{0,14}$'),
  add column cover_attribution jsonb check (
    cover_attribution is null or (
      jsonb_typeof(cover_attribution) = 'object'
      and coalesce(cover_attribution->>'source_url', '') like 'https://commons.wikimedia.org/wiki/File:%'
      and (cover_attribution->>'license_url' is null or cover_attribution->>'license_url' like 'https://creativecommons.org/%')
    )
  );

create unique index games_wikidata_zone_idx on games (zone_id, wikidata_id) where wikidata_id is not null;
