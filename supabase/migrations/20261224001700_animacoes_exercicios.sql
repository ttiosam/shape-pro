-- Animações demonstrativas dos exercícios.
-- Cada exercício do catálogo ganha uma animação em loop (MP4/WebM/GIF), uma capa,
-- a fonte/licença da animação e os músculos trabalhados. Nomes alternativos
-- (inclusive em inglês) ajudam a busca e o importador em lote de pacotes.
-- Também amplia o catálogo da SHAPE com os principais exercícios de academia.

alter table treino.exercicio
  add column animacao_path        text,
  add column animacao_capa_path   text,
  add column animacao_fonte       text check (animacao_fonte is null or length(animacao_fonte) <= 120),
  add column musculos             text[] not null default '{}',
  add column musculos_secundarios text[] not null default '{}',
  add column nomes_alternativos   text[] not null default '{}';

comment on column treino.exercicio.animacao_path is
  'Animação demonstrativa em loop no bucket público "exercicios" (mp4, webm ou gif).';
comment on column treino.exercicio.animacao_fonte is
  'De onde veio a animação (pacote licenciado, estúdio, própria), para controle de licença.';

create or replace function treino.musculo_valido(p text[])
returns boolean
language sql immutable
as $$
  select p <@ array['peitoral', 'peitoral_superior', 'deltoide_anterior', 'deltoide_lateral', 'deltoide_posterior',
    'trapezio', 'dorsal', 'romboides', 'lombar', 'biceps', 'braquial', 'triceps', 'antebraco', 'abdomen', 'obliquos',
    'gluteo_maximo', 'gluteo_medio', 'quadriceps', 'isquiotibiais', 'adutores', 'panturrilha', 'flexores_quadril']::text[]
$$;

alter table treino.exercicio
  add constraint exercicio_musculos_validos check (treino.musculo_valido(musculos) and treino.musculo_valido(musculos_secundarios));

create index exercicio_sem_animacao on treino.exercicio (ativo) where animacao_path is null;

grant insert (animacao_path, animacao_capa_path, animacao_fonte, musculos, musculos_secundarios, nomes_alternativos)
  on treino.exercicio to authenticated;
grant update (animacao_path, animacao_capa_path, animacao_fonte, musculos, musculos_secundarios, nomes_alternativos)
  on treino.exercicio to authenticated;

-- Exercício da SHAPE (criado_por nulo), criado pelo admin no importador de animações.
create or replace function treino.criar_exercicio_shape(
  p_nome text, p_grupo text, p_equipamento text, p_musculos text[] default '{}', p_nomes_alternativos text[] default '{}'
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not core.eh_admin() then
    raise exception 'Apenas o administrador cria exercícios da SHAPE' using errcode = '42501';
  end if;
  if exists (select 1 from treino.exercicio where criado_por is null and lower(nome) = lower(trim(p_nome))) then
    raise exception 'Já existe um exercício da SHAPE com esse nome' using errcode = '23505';
  end if;
  insert into treino.exercicio (nome, grupo, equipamento, musculos, nomes_alternativos, compartilhado)
  values (trim(p_nome), p_grupo, coalesce(nullif(trim(p_equipamento), ''), 'livre'), coalesce(p_musculos, '{}'),
          coalesce(p_nomes_alternativos, '{}'), true)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function treino.criar_exercicio_shape(text, text, text, text[], text[]) from public, anon;
grant execute on function treino.criar_exercicio_shape(text, text, text, text[], text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Catálogo da SHAPE: músculos e nomes alternativos dos exercícios existentes
-- e novos exercícios principais. Idempotente (casa pelo nome).
-- ---------------------------------------------------------------------------

create temporary table _catalogo (
  nome text, grupo text, equipamento text, musculos text[], secundarios text[], alternativos text[]
);

insert into _catalogo values
  ('Supino reto com barra', 'peito', 'barra', array['peitoral']::text[], array['deltoide_anterior', 'triceps']::text[], array['Barbell Bench Press', 'Bench Press', 'Supino reto']::text[]),
  ('Supino inclinado com halteres', 'peito', 'halteres', array['peitoral_superior']::text[], array['deltoide_anterior', 'triceps']::text[], array['Incline Dumbbell Bench Press', 'Incline Dumbbell Press']::text[]),
  ('Crucifixo no cabo', 'peito', 'cabo', array['peitoral']::text[], array['deltoide_anterior']::text[], array['Cable Fly', 'Cable Chest Fly', 'Cable Crossover Fly']::text[]),
  ('Flexão de braço', 'peito', 'peso corporal', array['peitoral']::text[], array['triceps', 'deltoide_anterior', 'abdomen']::text[], array['Push-up', 'Push Up', 'Pushup']::text[]),
  ('Supino máquina', 'peito', 'máquina', array['peitoral']::text[], array['triceps', 'deltoide_anterior']::text[], array['Machine Chest Press', 'Chest Press']::text[]),
  ('Puxada frontal', 'costas', 'máquina', array['dorsal']::text[], array['biceps', 'romboides']::text[], array['Lat Pulldown', 'Wide Grip Lat Pulldown', 'Pulldown']::text[]),
  ('Remada curvada com barra', 'costas', 'barra', array['dorsal', 'romboides']::text[], array['biceps', 'deltoide_posterior', 'lombar']::text[], array['Barbell Bent Over Row', 'Bent Over Row', 'Barbell Row']::text[]),
  ('Remada baixa no cabo', 'costas', 'cabo', array['dorsal', 'romboides']::text[], array['biceps', 'deltoide_posterior']::text[], array['Seated Cable Row', 'Cable Row']::text[]),
  ('Remada unilateral com halter', 'costas', 'halteres', array['dorsal']::text[], array['romboides', 'biceps']::text[], array['One Arm Dumbbell Row', 'Single Arm Dumbbell Row', 'Dumbbell Row']::text[]),
  ('Barra fixa', 'costas', 'peso corporal', array['dorsal']::text[], array['biceps', 'romboides']::text[], array['Pull-up', 'Pull Up', 'Pullup']::text[]),
  ('Desenvolvimento com halteres', 'ombros', 'halteres', array['deltoide_anterior', 'deltoide_lateral']::text[], array['triceps', 'trapezio']::text[], array['Dumbbell Shoulder Press', 'Seated Dumbbell Shoulder Press']::text[]),
  ('Elevação lateral', 'ombros', 'halteres', array['deltoide_lateral']::text[], array['trapezio']::text[], array['Dumbbell Lateral Raise', 'Lateral Raise']::text[]),
  ('Elevação frontal', 'ombros', 'halteres', array['deltoide_anterior']::text[], array['peitoral_superior']::text[], array['Dumbbell Front Raise', 'Front Raise']::text[]),
  ('Crucifixo invertido', 'ombros', 'máquina', array['deltoide_posterior']::text[], array['romboides', 'trapezio']::text[], array['Reverse Pec Deck', 'Rear Delt Fly', 'Reverse Fly']::text[]),
  ('Rosca direta com barra', 'biceps', 'barra', array['biceps']::text[], array['braquial', 'antebraco']::text[], array['Barbell Curl', 'Barbell Biceps Curl']::text[]),
  ('Rosca alternada', 'biceps', 'halteres', array['biceps']::text[], array['braquial', 'antebraco']::text[], array['Alternating Dumbbell Curl', 'Dumbbell Curl']::text[]),
  ('Rosca martelo', 'biceps', 'halteres', array['braquial', 'biceps']::text[], array['antebraco']::text[], array['Hammer Curl', 'Dumbbell Hammer Curl']::text[]),
  ('Tríceps no cabo', 'triceps', 'cabo', array['triceps']::text[], array[]::text[], array['Cable Triceps Pushdown', 'Triceps Pushdown', 'Tríceps pulley']::text[]),
  ('Tríceps francês', 'triceps', 'halteres', array['triceps']::text[], array[]::text[], array['Dumbbell Overhead Triceps Extension', 'Overhead Triceps Extension']::text[]),
  ('Mergulho no banco', 'triceps', 'peso corporal', array['triceps']::text[], array['peitoral', 'deltoide_anterior']::text[], array['Bench Dip', 'Bench Dips']::text[]),
  ('Prancha', 'abdomen', 'peso corporal', array['abdomen']::text[], array['obliquos', 'deltoide_anterior', 'gluteo_maximo']::text[], array['Plank', 'Front Plank']::text[]),
  ('Abdominal supra', 'abdomen', 'peso corporal', array['abdomen']::text[], array[]::text[], array['Crunch', 'Abdominal Crunch']::text[]),
  ('Elevação de pernas', 'abdomen', 'peso corporal', array['abdomen']::text[], array['flexores_quadril', 'obliquos']::text[], array['Lying Leg Raise', 'Leg Raise']::text[]),
  ('Extensão lombar', 'lombar', 'banco romano', array['lombar']::text[], array['gluteo_maximo', 'isquiotibiais']::text[], array['Back Extension', 'Hyperextension']::text[]),
  ('Agachamento livre', 'quadriceps', 'barra', array['quadriceps', 'gluteo_maximo']::text[], array['adutores', 'isquiotibiais', 'lombar']::text[], array['Barbell Back Squat', 'Back Squat', 'Barbell Squat', 'Squat']::text[]),
  ('Leg press 45°', 'quadriceps', 'máquina', array['quadriceps', 'gluteo_maximo']::text[], array['adutores', 'isquiotibiais']::text[], array['Leg Press', '45 Degree Leg Press', 'Sled Leg Press']::text[]),
  ('Cadeira extensora', 'quadriceps', 'máquina', array['quadriceps']::text[], array[]::text[], array['Leg Extension', 'Machine Leg Extension']::text[]),
  ('Afundo', 'quadriceps', 'halteres', array['quadriceps', 'gluteo_maximo']::text[], array['adutores', 'isquiotibiais']::text[], array['Dumbbell Lunge', 'Lunge', 'Dumbbell Forward Lunge']::text[]),
  ('Agachamento goblet', 'quadriceps', 'halter', array['quadriceps', 'gluteo_maximo']::text[], array['adutores', 'abdomen']::text[], array['Goblet Squat', 'Dumbbell Goblet Squat']::text[]),
  ('Mesa flexora', 'posteriores', 'máquina', array['isquiotibiais']::text[], array['panturrilha']::text[], array['Lying Leg Curl', 'Leg Curl']::text[]),
  ('Stiff', 'posteriores', 'barra', array['isquiotibiais', 'gluteo_maximo']::text[], array['lombar']::text[], array['Barbell Stiff Leg Deadlift', 'Stiff Leg Deadlift', 'Barbell Romanian Deadlift', 'Romanian Deadlift']::text[]),
  ('Levantamento terra', 'posteriores', 'barra', array['gluteo_maximo', 'isquiotibiais', 'lombar']::text[], array['quadriceps', 'trapezio', 'dorsal', 'antebraco']::text[], array['Barbell Deadlift', 'Deadlift', 'Conventional Deadlift']::text[]),
  ('Elevação de quadril', 'gluteos', 'barra', array['gluteo_maximo']::text[], array['isquiotibiais']::text[], array['Barbell Hip Thrust', 'Hip Thrust']::text[]),
  ('Abdução de quadril', 'gluteos', 'máquina', array['gluteo_medio']::text[], array[]::text[], array['Hip Abduction Machine', 'Seated Hip Abduction', 'Hip Abduction']::text[]),
  ('Glúteo no cabo', 'gluteos', 'cabo', array['gluteo_maximo']::text[], array['isquiotibiais']::text[], array['Cable Kickback', 'Cable Glute Kickback']::text[]),
  ('Panturrilha em pé', 'panturrilha', 'máquina', array['panturrilha']::text[], array[]::text[], array['Standing Calf Raise', 'Machine Standing Calf Raise']::text[]),
  ('Panturrilha sentado', 'panturrilha', 'máquina', array['panturrilha']::text[], array[]::text[], array['Seated Calf Raise']::text[]),
  ('Burpee', 'corpo_inteiro', 'peso corporal', array['quadriceps', 'peitoral']::text[], array['gluteo_maximo', 'triceps', 'abdomen', 'deltoide_anterior']::text[], array['Burpee', 'Burpees']::text[]),
  ('Kettlebell swing', 'corpo_inteiro', 'kettlebell', array['gluteo_maximo', 'isquiotibiais']::text[], array['lombar', 'abdomen', 'deltoide_anterior']::text[], array['Kettlebell Swing', 'Russian Kettlebell Swing']::text[]),
  ('Mobilidade de quadril 90/90', 'mobilidade', 'colchonete', array['gluteo_medio']::text[], array['flexores_quadril']::text[], array['90/90 Hip Stretch', '90 90 Hip Switch']::text[]),
  ('Rotação torácica', 'mobilidade', 'colchonete', array['obliquos']::text[], array['dorsal']::text[], array['Thoracic Rotation', 'Open Book Stretch']::text[]),
  ('Supino inclinado com barra', 'peito', 'barra', array['peitoral_superior']::text[], array['deltoide_anterior', 'triceps']::text[], array['Barbell Incline Bench Press', 'Incline Bench Press']::text[]),
  ('Supino declinado com barra', 'peito', 'barra', array['peitoral']::text[], array['triceps', 'deltoide_anterior']::text[], array['Barbell Decline Bench Press', 'Decline Bench Press']::text[]),
  ('Supino reto com halteres', 'peito', 'halteres', array['peitoral']::text[], array['deltoide_anterior', 'triceps']::text[], array['Dumbbell Bench Press', 'Dumbbell Chest Press']::text[]),
  ('Crucifixo reto com halteres', 'peito', 'halteres', array['peitoral']::text[], array['deltoide_anterior']::text[], array['Dumbbell Fly', 'Dumbbell Chest Fly', 'Flat Dumbbell Fly']::text[]),
  ('Voador (peck deck)', 'peito', 'máquina', array['peitoral']::text[], array['deltoide_anterior']::text[], array['Pec Deck Fly', 'Pec Deck', 'Machine Fly', 'Butterfly']::text[]),
  ('Cross-over', 'peito', 'cabo', array['peitoral']::text[], array['deltoide_anterior']::text[], array['Cable Crossover', 'High Cable Crossover']::text[]),
  ('Puxada com triângulo', 'costas', 'cabo', array['dorsal']::text[], array['biceps', 'romboides']::text[], array['Close Grip Lat Pulldown', 'V-Bar Lat Pulldown', 'Close Grip Pulldown']::text[]),
  ('Pulldown com corda', 'costas', 'cabo', array['dorsal']::text[], array['triceps']::text[], array['Straight Arm Pulldown', 'Cable Straight Arm Pulldown', 'Rope Straight Arm Pulldown']::text[]),
  ('Remada cavalinho', 'costas', 'barra', array['dorsal', 'romboides']::text[], array['biceps', 'deltoide_posterior']::text[], array['T-Bar Row', 'T Bar Row', 'Landmine Row']::text[]),
  ('Remada máquina', 'costas', 'máquina', array['dorsal', 'romboides']::text[], array['biceps', 'deltoide_posterior']::text[], array['Machine Row', 'Seated Machine Row', 'Lever Row']::text[]),
  ('Barra fixa graviton', 'costas', 'máquina', array['dorsal']::text[], array['biceps', 'romboides']::text[], array['Assisted Pull-up', 'Assisted Pull Up', 'Machine Assisted Pull-up']::text[]),
  ('Encolhimento com halteres', 'costas', 'halteres', array['trapezio']::text[], array['antebraco']::text[], array['Dumbbell Shrug', 'Shrug']::text[]),
  ('Desenvolvimento militar com barra', 'ombros', 'barra', array['deltoide_anterior', 'deltoide_lateral']::text[], array['triceps', 'trapezio', 'abdomen']::text[], array['Barbell Overhead Press', 'Military Press', 'Overhead Press', 'Standing Barbell Shoulder Press']::text[]),
  ('Desenvolvimento máquina', 'ombros', 'máquina', array['deltoide_anterior', 'deltoide_lateral']::text[], array['triceps']::text[], array['Machine Shoulder Press', 'Lever Shoulder Press']::text[]),
  ('Elevação lateral no cabo', 'ombros', 'cabo', array['deltoide_lateral']::text[], array['trapezio']::text[], array['Cable Lateral Raise', 'Single Arm Cable Lateral Raise']::text[]),
  ('Face pull', 'ombros', 'cabo', array['deltoide_posterior']::text[], array['romboides', 'trapezio']::text[], array['Cable Face Pull', 'Face Pull']::text[]),
  ('Remada alta', 'ombros', 'barra', array['deltoide_lateral', 'trapezio']::text[], array['biceps']::text[], array['Barbell Upright Row', 'Upright Row']::text[]),
  ('Rosca scott', 'biceps', 'barra', array['biceps']::text[], array['braquial']::text[], array['Preacher Curl', 'EZ Barbell Preacher Curl', 'Barbell Preacher Curl']::text[]),
  ('Rosca concentrada', 'biceps', 'halteres', array['biceps']::text[], array['braquial']::text[], array['Concentration Curl', 'Dumbbell Concentration Curl']::text[]),
  ('Rosca no cabo', 'biceps', 'cabo', array['biceps']::text[], array['braquial', 'antebraco']::text[], array['Cable Curl', 'Cable Biceps Curl']::text[]),
  ('Rosca inversa', 'antebraco', 'barra', array['antebraco', 'braquial']::text[], array['biceps']::text[], array['Reverse Curl', 'Barbell Reverse Curl']::text[]),
  ('Tríceps testa', 'triceps', 'barra', array['triceps']::text[], array[]::text[], array['EZ Barbell Lying Triceps Extension', 'Lying Triceps Extension', 'Skull Crusher', 'Barbell Lying Triceps Extension']::text[]),
  ('Tríceps corda', 'triceps', 'cabo', array['triceps']::text[], array[]::text[], array['Cable Rope Triceps Pushdown', 'Rope Pushdown', 'Rope Triceps Pushdown']::text[]),
  ('Tríceps coice', 'triceps', 'halteres', array['triceps']::text[], array[]::text[], array['Dumbbell Kickback', 'Triceps Kickback']::text[]),
  ('Paralelas', 'triceps', 'peso corporal', array['triceps', 'peitoral']::text[], array['deltoide_anterior']::text[], array['Chest Dip', 'Triceps Dip', 'Parallel Bar Dip', 'Dips']::text[]),
  ('Supino fechado', 'triceps', 'barra', array['triceps']::text[], array['peitoral', 'deltoide_anterior']::text[], array['Close Grip Bench Press', 'Barbell Close Grip Bench Press']::text[]),
  ('Agachamento no smith', 'quadriceps', 'smith', array['quadriceps', 'gluteo_maximo']::text[], array['adutores', 'isquiotibiais']::text[], array['Smith Machine Squat', 'Smith Squat']::text[]),
  ('Agachamento hack', 'quadriceps', 'máquina', array['quadriceps']::text[], array['gluteo_maximo', 'adutores']::text[], array['Hack Squat', 'Machine Hack Squat', 'Sled Hack Squat']::text[]),
  ('Agachamento búlgaro', 'quadriceps', 'halteres', array['quadriceps', 'gluteo_maximo']::text[], array['adutores', 'isquiotibiais']::text[], array['Bulgarian Split Squat', 'Dumbbell Bulgarian Split Squat']::text[]),
  ('Agachamento sumô', 'gluteos', 'halter', array['gluteo_maximo', 'adutores']::text[], array['quadriceps']::text[], array['Sumo Squat', 'Dumbbell Sumo Squat']::text[]),
  ('Passada (avanço caminhando)', 'quadriceps', 'halteres', array['quadriceps', 'gluteo_maximo']::text[], array['isquiotibiais', 'adutores']::text[], array['Walking Lunge', 'Dumbbell Walking Lunge']::text[]),
  ('Cadeira flexora', 'posteriores', 'máquina', array['isquiotibiais']::text[], array[]::text[], array['Seated Leg Curl', 'Seated Hamstring Curl']::text[]),
  ('Stiff com halteres', 'posteriores', 'halteres', array['isquiotibiais', 'gluteo_maximo']::text[], array['lombar']::text[], array['Dumbbell Romanian Deadlift', 'Dumbbell Stiff Leg Deadlift']::text[]),
  ('Bom dia', 'posteriores', 'barra', array['isquiotibiais', 'lombar']::text[], array['gluteo_maximo']::text[], array['Good Morning', 'Barbell Good Morning']::text[]),
  ('Cadeira adutora', 'quadriceps', 'máquina', array['adutores']::text[], array[]::text[], array['Hip Adduction Machine', 'Seated Hip Adduction', 'Hip Adduction']::text[]),
  ('Elevação pélvica no solo', 'gluteos', 'peso corporal', array['gluteo_maximo']::text[], array['isquiotibiais']::text[], array['Glute Bridge', 'Bodyweight Glute Bridge']::text[]),
  ('Coice na máquina', 'gluteos', 'máquina', array['gluteo_maximo']::text[], array['isquiotibiais']::text[], array['Glute Kickback Machine', 'Machine Glute Kickback']::text[]),
  ('Panturrilha no leg press', 'panturrilha', 'máquina', array['panturrilha']::text[], array[]::text[], array['Leg Press Calf Raise', 'Calf Press']::text[]),
  ('Abdominal infra', 'abdomen', 'peso corporal', array['abdomen']::text[], array['flexores_quadril']::text[], array['Reverse Crunch']::text[]),
  ('Abdominal oblíquo', 'abdomen', 'peso corporal', array['obliquos']::text[], array['abdomen']::text[], array['Oblique Crunch', 'Cross Body Crunch', 'Bicycle Crunch']::text[]),
  ('Prancha lateral', 'abdomen', 'peso corporal', array['obliquos']::text[], array['abdomen', 'gluteo_medio']::text[], array['Side Plank']::text[]),
  ('Abdominal na polia', 'abdomen', 'cabo', array['abdomen']::text[], array['obliquos']::text[], array['Cable Crunch', 'Kneeling Cable Crunch']::text[]),
  ('Elevação de pernas na barra', 'abdomen', 'peso corporal', array['abdomen']::text[], array['flexores_quadril', 'antebraco']::text[], array['Hanging Leg Raise', 'Hanging Knee Raise']::text[]),
  ('Russian twist', 'abdomen', 'peso corporal', array['obliquos']::text[], array['abdomen']::text[], array['Russian Twist']::text[]),
  ('Mountain climber', 'corpo_inteiro', 'peso corporal', array['abdomen']::text[], array['quadriceps', 'deltoide_anterior', 'flexores_quadril']::text[], array['Mountain Climber', 'Mountain Climbers']::text[]),
  ('Agachamento com salto', 'corpo_inteiro', 'peso corporal', array['quadriceps', 'gluteo_maximo']::text[], array['panturrilha']::text[], array['Jump Squat', 'Squat Jump']::text[]),
  ('Polichinelo', 'cardio', 'peso corporal', array['panturrilha']::text[], array['deltoide_lateral', 'gluteo_medio']::text[], array['Jumping Jack', 'Jumping Jacks']::text[]);

update treino.exercicio x
   set musculos = c.musculos, musculos_secundarios = c.secundarios, nomes_alternativos = c.alternativos
  from _catalogo c
 where x.criado_por is null and lower(x.nome) = lower(c.nome);

insert into treino.exercicio (nome, grupo, equipamento, musculos, musculos_secundarios, nomes_alternativos, compartilhado)
select c.nome, c.grupo, c.equipamento, c.musculos, c.secundarios, c.alternativos, true
  from _catalogo c
 where not exists (select 1 from treino.exercicio x where x.criado_por is null and lower(x.nome) = lower(c.nome));

drop table _catalogo;

-- ---------------------------------------------------------------------------
-- Programa do aluno: inclui animação, capa e músculos de cada exercício.
-- (mesma função da etapa 5, com os campos novos)
-- ---------------------------------------------------------------------------

create or replace function treino.resumo_exercicio(x treino.exercicio)
returns jsonb
language sql stable
as $$
  select case when x.id is null then null else jsonb_build_object(
    'nome', x.nome, 'grupo', x.grupo, 'equipamento', x.equipamento, 'instrucoes', x.instrucoes,
    'midia_path', x.midia_path, 'animacao_path', x.animacao_path, 'animacao_capa_path', x.animacao_capa_path,
    'musculos', to_jsonb(x.musculos), 'musculos_secundarios', to_jsonb(x.musculos_secundarios)) end
$$;

-- Troca, na definição atual (que já tem o acesso do nutricionista), os dois
-- objetos montados à mão pelo resumo com animação e músculos.
do $$
declare
  def text;
  antes text;
begin
  def := pg_get_functiondef('saude.ler_programa(uuid)'::regprocedure);
  antes := def;
  def := regexp_replace(def,
    '''exercicio'', jsonb_build_object\(''nome'', x\.nome.*?''midia_path'', x\.midia_path\),',
    '''exercicio'', treino.resumo_exercicio(x),');
  def := regexp_replace(def,
    '''alternativo'', case when a\.id is null then null else.*?''midia_path'', a\.midia_path\) end,',
    '''alternativo'', treino.resumo_exercicio(a),');
  if def = antes or position('resumo_exercicio(a)' in def) = 0 or position('resumo_exercicio(x)' in def) = 0 then
    raise exception 'saude.ler_programa não tem o formato esperado';
  end if;
  execute def;
end;
$$;
