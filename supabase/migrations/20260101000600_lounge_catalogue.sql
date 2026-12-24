-- Retire the prototype inventory while keeping its booking references intact.
update zones set is_active = false
where (id, slug) in (
  ('11111111-1111-4111-8111-111111111101'::uuid, 'pc-arena'),
  ('11111111-1111-4111-8111-111111111103'::uuid, 'vr-zone')
);

insert into zones (
  id, slug, name, tagline, description, equipment, accent,
  min_players, max_players, players_per_resource, sort_order, is_active
) values
  ('11111111-1111-4111-8111-111111111102', 'console-lounge', 'PlayStation',
   'Play a session on one of three setups.', 'Each reservation is for a PlayStation setup.', 'PlayStation console',
   'violet', 1, 4, 4, 1, true),
  ('11111111-1111-4111-8111-111111111104', 'sim-racing', 'Sim racing',
   'Book time at the racing rig.', 'One driver uses the sim racing setup per session.', 'Sim racing rig',
   'violet', 1, 1, 1, 2, true)
on conflict do nothing;

update zones set
  name = 'PlayStation',
  tagline = 'Play a session on one of three setups.',
  description = 'Each reservation is for a PlayStation setup.',
  equipment = 'PlayStation console',
  features = '[]',
  accent = 'violet',
  min_players = 1,
  sort_order = 1
where id = '11111111-1111-4111-8111-111111111102'
  and slug = 'console-lounge' and name = 'Console Lounge';

-- Top up the known default console inventory without adding to owner-managed inventory.
insert into resources (zone_id, code, name, sort_order)
select z.id, station.code, station.name, station.position
from zones z
cross join (values
  ('CONSOLE-01', 'PlayStation 1', 1),
  ('CONSOLE-02', 'PlayStation 2', 2),
  ('CONSOLE-03', 'PlayStation 3', 3)
) as station(code, name, position)
where z.id = '11111111-1111-4111-8111-111111111102'
  and not exists (
    select 1 from resources r
    where r.zone_id = z.id and r.code not in ('CONSOLE-01', 'CONSOLE-02', 'CONSOLE-03')
  )
on conflict (zone_id, code) do nothing;

insert into resources (zone_id, code, name, sort_order)
select id, 'SIM-01', 'Sim racing rig', 1
from zones z
where z.id = '11111111-1111-4111-8111-111111111104'
  and not exists (select 1 from resources r where r.zone_id = z.id)
on conflict (zone_id, code) do nothing;

-- Staff configure session lengths and rates for new inventory before online booking.
