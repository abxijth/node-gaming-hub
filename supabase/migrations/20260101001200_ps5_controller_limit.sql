update public.zones set max_extra_controllers = 1
where slug = 'console-lounge' and max_extra_controllers > 1;

alter table public.zones add constraint ps5_extra_controller_limit
  check (slug <> 'console-lounge' or max_extra_controllers <= 1);
