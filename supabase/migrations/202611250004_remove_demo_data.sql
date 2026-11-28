-- ============================================================================
-- Migration 0004: Remove função e eventuais dados de demonstração no Supabase
-- ============================================================================

drop function if exists public.seed_demo_obras_for_current_user();

delete from public.obras
where id like 'obra-pa-%'
   or id like 'obra-ga-%'
   or id like 'obra-cj-%'
   or id in ('obra-parque-aguas', 'obra-galpao-anhanguera', 'obra-clinica-jardins')
   or name in (
     'Residencial Parque das Águas',
     'Galpão Logístico Anhanguera',
     'Clínica Médica Jardins'
   );
