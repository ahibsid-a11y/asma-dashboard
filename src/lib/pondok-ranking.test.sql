-- Read-only fixtures exercise the exact aggregate query from the Pondok ranking migration.
-- Each returned passed value must be true; no application records are changed.
WITH fixture_subjects(id,is_active,"group") AS (VALUES ('math',true,'Umum'),('arabic',true,'Bahasa Arab'),('inactive',false,'Umum')),
fixture_assignments(class_name,academic_year,subject_id) AS (
 SELECT c,'2026/2027',s FROM (VALUES ('Kelas 7A'),('Kelas 7B'),('Kelas 8A'),('Kelas 9A')) classes(c) CROSS JOIN (VALUES ('math'),('arabic'),('inactive')) subjects(s)
 UNION ALL SELECT 'Kelas 7A','2025/2026','old'
), fixture_profiles(id,class,account_type,status) AS (
 SELECT 's'||n,'Kelas 7A','santri','Aktif' FROM generate_series(1,12) n
 UNION ALL VALUES ('missing','Kelas 7B','santri','Aktif'),('zero','Kelas 8A','santri','Aktif'),('outsider','Kelas 9A','santri','Aktif')
), fixture_scores(student_id,subject_id,semester,academic_year,final_score) AS (
 SELECT 's'||n,s,'1','2026/2027',CASE WHEN n<=2 THEN 100::numeric ELSE (220-n*10)/2::numeric END FROM generate_series(1,12) n CROSS JOIN (VALUES ('math'),('arabic')) subjects(s)
 UNION ALL VALUES ('missing','math','1','2026/2027',80),('zero','math','1','2026/2027',0),('zero','arabic','1','2026/2027',0),('outsider','math','1','2026/2027',999),('outsider','arabic','1','2026/2027',999),('s1','math','2','2026/2027',999),('s1','math','1','2025/2026',999),('s1','inactive','1','2026/2027',999)
), scenarios(test,class_name,student_id,expected) AS (VALUES
 ('tied first','Kelas 7A','s1','{"total":200,"rank":1,"status":"ready"}'::jsonb),
 ('tied second','7A','s2','{"total":200,"rank":1,"status":"ready"}'::jsonb),
 ('competition rank','Kelas 7A','s3','{"total":190,"rank":3,"status":"ready"}'::jsonb),
 ('rank ten','Kelas 7A','s10','{"total":120,"rank":10,"status":"ready"}'::jsonb),
 ('outside ten','Kelas 7A','s11','{"total":110,"rank":null,"status":"ready"}'::jsonb),
 ('incomplete not zero','Kelas 7B','missing','{"total":null,"rank":null,"status":"incomplete"}'::jsonb),
 ('real zero','Kelas 8A','zero','{"total":0,"rank":1,"status":"ready"}'::jsonb)
)
SELECT scenario.test, actual=expected AS passed, actual FROM scenarios scenario CROSS JOIN LATERAL (
WITH assigned AS (
    SELECT DISTINCT a.id::text AS subject_id
    FROM fixture_subjects a JOIN fixture_assignments c ON c.subject_id = a.id::text
    WHERE a.is_active AND a."group" IN ('Umum','Diniyyah','Bahasa Arab','Muatan Lokal')
      AND c.academic_year = '2026/2027'
      AND lower(regexp_replace(trim(c.class_name), '^kelas\s*', '', 'i')) = lower(regexp_replace(trim(scenario.class_name), '^kelas\s*', '', 'i'))
  ), classmates AS (
    SELECT p.id FROM fixture_profiles p WHERE p.account_type='santri'
      AND (p.status='Aktif' OR p.id=scenario.student_id)
      AND lower(regexp_replace(trim(p.class), '^kelas\s*', '', 'i')) = lower(regexp_replace(trim(scenario.class_name), '^kelas\s*', '', 'i'))
  ), totals AS (
    SELECT p.id, count(s.final_score) AS scored, sum(s.final_score) AS total
    FROM classmates p CROSS JOIN assigned a
    LEFT JOIN fixture_scores s ON s.student_id=p.id AND s.subject_id=a.subject_id
      AND s.semester='1' AND s.academic_year='2026/2027'
    GROUP BY p.id
  ), ranked AS (
    SELECT id,total,rank() OVER (ORDER BY total DESC) AS position FROM totals
    WHERE scored=(SELECT count(*) FROM assigned)
  )
  SELECT jsonb_build_object(
    'total',CASE WHEN t.scored=(SELECT count(*) FROM assigned) THEN t.total ELSE NULL END,
    'rank',CASE WHEN NOT EXISTS(SELECT 1 FROM totals WHERE scored < (SELECT count(*) FROM assigned)) AND r.position<=10 THEN r.position ELSE NULL END,
    'status',CASE WHEN NOT EXISTS(SELECT 1 FROM assigned) THEN 'no_subjects'
      WHEN EXISTS(SELECT 1 FROM totals WHERE scored < (SELECT count(*) FROM assigned)) THEN 'incomplete' ELSE 'ready' END
  ) AS actual FROM totals t LEFT JOIN ranked r ON r.id=t.id WHERE t.id=scenario.student_id
) calculated ORDER BY scenario.test;
