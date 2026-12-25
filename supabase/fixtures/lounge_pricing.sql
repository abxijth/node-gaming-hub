-- Opt-in fixture for local preview. Apply after migrations and seed.sql.
update zones set extra_controller_paise = 6000, max_extra_controllers = 1
where slug = 'console-lounge';

insert into zone_durations (zone_id, minutes, price_paise, label, sort_order, is_active, is_standard)
select z.id, rate.minutes, rate.price, rate.label, rate.minutes, true, rate.standard
from (values
  ('console-lounge', 15, 0, '15 minutes', false),
  ('console-lounge', 30, 7900, '30 minutes', true),
  ('console-lounge', 60, 14900, '1 hour', true),
  ('sim-racing', 10, 4900, '10 minutes', true),
  ('sim-racing', 15, 7900, '15 minutes', true),
  ('sim-racing', 30, 14900, '30 minutes', true),
  ('sim-racing', 60, 26900, '1 hour', true)
) as rate(slug, minutes, price, label, standard)
join zones z on z.slug = rate.slug
on conflict (zone_id, minutes) do update
set price_paise = excluded.price_paise, label = excluded.label, sort_order = excluded.sort_order,
    is_active = excluded.is_active, is_standard = excluded.is_standard;

update zone_durations set is_active = false
where zone_id = (select id from zones where slug = 'sim-racing') and minutes = 20;

insert into settings (key, value) values ('slot_interval_minutes', '5'::jsonb)
on conflict (key) do update set value = excluded.value;

-- Show the owner's quoted totals in the preview without the seeded demo offers.
update promotions set is_active = false where id in (
  '44444444-4444-4444-8444-444444444101',
  '44444444-4444-4444-8444-444444444102',
  '44444444-4444-4444-8444-444444444103'
);

-- The list does not confirm that this game is installed and playable.
insert into games (id, zone_id, title, status, rates_paise)
select 'fd4817d2-83b8-445a-9503-720367483601', id, 'Grand Theft Auto VI', 'coming_soon',
       '{"15":7900,"30":12900,"60":19900}'::jsonb
from zones where slug = 'console-lounge'
on conflict (id) do nothing;
