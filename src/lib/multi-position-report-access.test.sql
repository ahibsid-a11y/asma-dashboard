-- Read-only fixtures for the report overseer rule; no application records are changed.
-- A staff member's additional leadership position must have the same report access
-- as the corresponding primary role. Non-leadership positions and students gain none.
WITH fixture_users(id, primary_role) AS (
  VALUES
    ('musyrif-with-waka', 'musyrif_asrama'),
    ('musyrif-only', 'musyrif_asrama'),
    ('primary-waka', 'waka_kurikulum'),
    ('student', 'santri')
), fixture_positions(user_id, position) AS (
  VALUES
    ('musyrif-with-waka', 'musyrif_asrama'),
    ('musyrif-with-waka', 'wali_kelas'),
    ('musyrif-with-waka', 'waka_kurikulum'),
    ('musyrif-only', 'musyrif_asrama'),
    ('musyrif-only', 'wali_kelas'),
    ('primary-waka', 'waka_kurikulum')
), scenarios(test, user_id, expected) AS (
  VALUES
    ('additional Waka Kurikulum grants report access', 'musyrif-with-waka', true),
    ('non-leadership additional positions do not grant access', 'musyrif-only', false),
    ('primary Waka Kurikulum keeps report access', 'primary-waka', true),
    ('student does not gain overseer access', 'student', false)
)
SELECT
  scenarios.test,
  actual = scenarios.expected AS passed,
  actual
FROM scenarios
CROSS JOIN LATERAL (
  SELECT EXISTS (
    SELECT 1
    FROM fixture_users
    WHERE id = scenarios.user_id
      AND primary_role IN ('super_admin','mudir','kepala_sekolah','kepala_tu','waka_kurikulum','kabid_kesantrian')
  ) OR EXISTS (
    SELECT 1
    FROM fixture_positions
    WHERE user_id = scenarios.user_id
      AND position IN ('super_admin','mudir','kepala_sekolah','kepala_tu','waka_kurikulum','kabid_kesantrian')
  ) AS actual
) calculated
ORDER BY scenarios.test;
