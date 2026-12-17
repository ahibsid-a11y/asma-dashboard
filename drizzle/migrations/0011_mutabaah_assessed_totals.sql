CREATE OR REPLACE FUNCTION public.get_mutabaah_assessed_totals(_student_ids uuid[], _date_from date, _date_to date) RETURNS TABLE (dimension text, student_id uuid, activity_id uuid, day date, completed bigint, expected bigint) LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
WITH eligible AS (
 SELECT r.student_id,r.activity_id,r.date,COALESCE(r.assessment_status, CASE WHEN r.status THEN 'completed' ELSE 'unassessed' END) AS assessment
 FROM public.mutabaah_records r JOIN public.mutabaah_activities a ON a.id=r.activity_id AND a.is_active
 WHERE r.student_id=ANY(_student_ids) AND r.date BETWEEN _date_from AND _date_to
), assessed AS (SELECT * FROM eligible WHERE assessment IN ('completed','missed'))
SELECT CASE WHEN GROUPING(student_id)=0 AND GROUPING(activity_id)=0 THEN 'student_activity' WHEN GROUPING(student_id)=0 THEN 'student' WHEN GROUPING(activity_id)=0 THEN 'activity' WHEN GROUPING(date)=0 THEN 'day' ELSE 'overall' END,
 student_id,activity_id,date,COUNT(*) FILTER (WHERE assessment='completed'),COUNT(*)
FROM assessed GROUP BY GROUPING SETS ((student_id,activity_id),(student_id),(activity_id),(date),());
$$;
REVOKE ALL ON FUNCTION public.get_mutabaah_assessed_totals(uuid[],date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mutabaah_assessed_totals(uuid[],date,date) TO authenticated,service_role;