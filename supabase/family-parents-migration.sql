-- אב/אם בקישורי משפחה + קישור דו־כיווני (בן↔אב, בת↔אם וכו׳).

alter table public.congregant_relations
  drop constraint if exists congregant_relations_relation_check;

alter table public.congregant_relations
  add constraint congregant_relations_relation_check
  check (relation in ('son', 'daughter', 'husband', 'wife', 'father', 'mother'));

comment on column public.congregant_relations.relation is
  'קרבה מנקודת מבט של congregant_id כלפי related_id: בן/בת/בעל/אשה/אב/אם';
