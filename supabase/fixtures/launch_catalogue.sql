-- Apply after lounge_pricing.sql to publish the owner-approved launch catalogue.
with catalogue (setup, title, description, cover_url, rates_paise) as (
  values
    ('console-lounge', 'Gran Turismo 7',
      'Race on real and fictional circuits, collect cars, and tune your favourites for time trials and races.',
      'https://www.gran-turismo.com/images/c/i101nzxi8307fO.jpg', null::jsonb),
    ('console-lounge', 'Grand Theft Auto VI',
      'An open-world action adventure set in Vice City and across the state of Leonida, following Lucia and Jason.',
      'https://media-rockstargames-com.akamaized.net/tina-uploads/posts/39akk424a9oo53/e470e29da13848abd31dfd8ea0e95a0eeffd0511.jpg?im=Resize,width=960',
      '{"15":7900,"30":12900,"60":19900}'::jsonb),
    ('console-lounge', 'WWE 2K23',
      'Step into the ring with WWE superstars and legends in exhibition matches, or try the WarGames match type.',
      'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1942660/capsule_616x353.jpg?t=1730480315', null),
    ('console-lounge', 'EA Sports FC 26',
      'Play a quick football match with your favourite clubs and national teams, or bring a friend for local head-to-head.',
      'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/3405690/7a4a2467300194840eb2116c2126c2d2422b4e12/capsule_616x353.jpg?t=1789751159', null),
    ('console-lounge', 'Tekken 8',
      'Choose a fighter and go head-to-head in fast, one-on-one 3D battles.',
      'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1778820/capsule_616x353.jpg?t=1794438159', null),
    ('console-lounge', 'Uncharted: Legacy of Thieves Collection',
      'Follow Nathan Drake and Chloe Frazer in two cinematic single-player adventures: A Thief’s End and The Lost Legacy.',
      'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1659420/capsule_616x353.jpg?t=1779309472', null),
    ('console-lounge', 'Red Dead Redemption 2',
      'Ride through the American frontier as Arthur Morgan in an open-world Western with story missions and exploration.',
      'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1174180/capsule_616x353.jpg?t=1759502961', null),
    ('sim-racing', 'Forza Horizon 5',
      'Explore an open-world take on Mexico, take on street and off-road races, or cruise through the countryside.',
      'https://cdn.akamai.steamstatic.com/steam/apps/1551360/capsule_616x353.jpg', null),
    ('sim-racing', 'Assetto Corsa',
      'Practise laps and race on laser-scanned circuits in a driving simulator focused on realistic car handling.',
      'https://cdn.akamai.steamstatic.com/steam/apps/244210/capsule_616x353.jpg', null)
), entries as (
  select zones.id as zone_id, catalogue.*
  from catalogue join public.zones on zones.slug = catalogue.setup
), updated as (
  update public.games as game
  set description = entry.description, cover_url = entry.cover_url,
      rates_paise = entry.rates_paise, status = 'available', cover_attribution = null
  from entries as entry
  where game.zone_id = entry.zone_id and lower(game.title) = lower(entry.title)
  returning game.zone_id, lower(game.title) as title
)
insert into public.games (zone_id, title, description, cover_url, rates_paise, status)
select entry.zone_id, entry.title, entry.description, entry.cover_url, entry.rates_paise, 'available'
from entries as entry
where not exists (
  select 1 from updated where updated.zone_id = entry.zone_id and updated.title = lower(entry.title)
);
