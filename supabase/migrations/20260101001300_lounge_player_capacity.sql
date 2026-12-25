update public.zones
set min_players = 1, max_players = 2, players_per_resource = 2,
    description = 'One or two players share a PlayStation setup.'
where slug = 'console-lounge';

update public.zones set min_players = 1, max_players = 1, players_per_resource = 1
where slug = 'sim-racing';

alter table public.zones add constraint lounge_player_capacity check (
  case slug
    when 'console-lounge' then min_players = 1 and max_players = 2 and players_per_resource = 2
    when 'sim-racing' then min_players = 1 and max_players = 1 and players_per_resource = 1
    else true
  end
);
