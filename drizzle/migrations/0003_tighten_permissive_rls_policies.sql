-- 1. ekskuls
DROP POLICY IF EXISTS "ekskuls_read" ON public.ekskuls;
DROP POLICY IF EXISTS "auth_write_ekskuls" ON public.ekskuls;
DROP POLICY IF EXISTS "auth_update_ekskuls" ON public.ekskuls;
DROP POLICY IF EXISTS "auth_delete_ekskuls" ON public.ekskuls;

CREATE POLICY "ekskuls_read"
  ON public.ekskuls FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR is_active = true);

CREATE POLICY "staff_insert_ekskuls"
  ON public.ekskuls FOR INSERT TO authenticated
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "staff_update_ekskuls"
  ON public.ekskuls FOR UPDATE TO authenticated
  USING (public.is_not_santri(auth.uid()))
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "staff_delete_ekskuls"
  ON public.ekskuls FOR DELETE TO authenticated
  USING (public.is_not_santri(auth.uid()));

-- 2. ekskul_enrollments
DROP POLICY IF EXISTS "ekskul_enrollments_read" ON public.ekskul_enrollments;
DROP POLICY IF EXISTS "auth_write_ekskul_enrollments" ON public.ekskul_enrollments;
DROP POLICY IF EXISTS "auth_update_ekskul_enrollments" ON public.ekskul_enrollments;
DROP POLICY IF EXISTS "auth_delete_ekskul_enrollments" ON public.ekskul_enrollments;

CREATE POLICY "ekskul_enrollments_read"
  ON public.ekskul_enrollments FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR student_id = auth.uid());

CREATE POLICY "ekskul_enrollments_insert"
  ON public.ekskul_enrollments FOR INSERT TO authenticated
  WITH CHECK (public.is_not_santri(auth.uid()) OR student_id = auth.uid());

CREATE POLICY "ekskul_enrollments_update"
  ON public.ekskul_enrollments FOR UPDATE TO authenticated
  USING (public.is_not_santri(auth.uid()) OR student_id = auth.uid())
  WITH CHECK (public.is_not_santri(auth.uid()) OR student_id = auth.uid());

CREATE POLICY "ekskul_enrollments_delete"
  ON public.ekskul_enrollments FOR DELETE TO authenticated
  USING (public.is_not_santri(auth.uid()));

-- 3. ekskul_payments
DROP POLICY IF EXISTS "ekskul_payments_read" ON public.ekskul_payments;
DROP POLICY IF EXISTS "auth_write_ekskul_payments" ON public.ekskul_payments;
DROP POLICY IF EXISTS "auth_update_ekskul_payments" ON public.ekskul_payments;
DROP POLICY IF EXISTS "auth_delete_ekskul_payments" ON public.ekskul_payments;

CREATE POLICY "ekskul_payments_read"
  ON public.ekskul_payments FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR student_id = auth.uid());

CREATE POLICY "ekskul_payments_insert"
  ON public.ekskul_payments FOR INSERT TO authenticated
  WITH CHECK (public.is_not_santri(auth.uid()) OR student_id = auth.uid());

CREATE POLICY "ekskul_payments_update"
  ON public.ekskul_payments FOR UPDATE TO authenticated
  USING (public.is_not_santri(auth.uid()))
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "ekskul_payments_delete"
  ON public.ekskul_payments FOR DELETE TO authenticated
  USING (public.is_not_santri(auth.uid()));

-- 4. ekskul_sessions
DROP POLICY IF EXISTS "ekskul_sessions_read" ON public.ekskul_sessions;
DROP POLICY IF EXISTS "auth_write_ekskul_sessions" ON public.ekskul_sessions;
DROP POLICY IF EXISTS "auth_update_ekskul_sessions" ON public.ekskul_sessions;
DROP POLICY IF EXISTS "auth_delete_ekskul_sessions" ON public.ekskul_sessions;

CREATE POLICY "ekskul_sessions_read"
  ON public.ekskul_sessions FOR SELECT TO authenticated
  USING (
    public.is_not_santri(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.ekskul_enrollments e
      WHERE e.ekskul_id = ekskul_sessions.ekskul_id
        AND e.student_id = auth.uid()
    )
  );

CREATE POLICY "ekskul_sessions_insert"
  ON public.ekskul_sessions FOR INSERT TO authenticated
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "ekskul_sessions_update"
  ON public.ekskul_sessions FOR UPDATE TO authenticated
  USING (public.is_not_santri(auth.uid()))
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "ekskul_sessions_delete"
  ON public.ekskul_sessions FOR DELETE TO authenticated
  USING (public.is_not_santri(auth.uid()));

-- 5. ekskul_attendances
DROP POLICY IF EXISTS "ekskul_attendances_read" ON public.ekskul_attendances;
DROP POLICY IF EXISTS "auth_write_ekskul_attendances" ON public.ekskul_attendances;
DROP POLICY IF EXISTS "auth_update_ekskul_attendances" ON public.ekskul_attendances;
DROP POLICY IF EXISTS "auth_delete_ekskul_attendances" ON public.ekskul_attendances;

CREATE POLICY "ekskul_attendances_read"
  ON public.ekskul_attendances FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR student_id = auth.uid());

CREATE POLICY "ekskul_attendances_insert"
  ON public.ekskul_attendances FOR INSERT TO authenticated
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "ekskul_attendances_update"
  ON public.ekskul_attendances FOR UPDATE TO authenticated
  USING (public.is_not_santri(auth.uid()))
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "ekskul_attendances_delete"
  ON public.ekskul_attendances FOR DELETE TO authenticated
  USING (public.is_not_santri(auth.uid()));

-- 6. ekskul_grades
DROP POLICY IF EXISTS "ekskul_grades_read" ON public.ekskul_grades;
DROP POLICY IF EXISTS "auth_write_ekskul_grades" ON public.ekskul_grades;
DROP POLICY IF EXISTS "auth_update_ekskul_grades" ON public.ekskul_grades;
DROP POLICY IF EXISTS "auth_delete_ekskul_grades" ON public.ekskul_grades;

CREATE POLICY "ekskul_grades_read"
  ON public.ekskul_grades FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR student_id = auth.uid());

CREATE POLICY "ekskul_grades_insert"
  ON public.ekskul_grades FOR INSERT TO authenticated
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "ekskul_grades_update"
  ON public.ekskul_grades FOR UPDATE TO authenticated
  USING (public.is_not_santri(auth.uid()))
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "ekskul_grades_delete"
  ON public.ekskul_grades FOR DELETE TO authenticated
  USING (public.is_not_santri(auth.uid()));

-- 7. curriculum_plans
DROP POLICY IF EXISTS "Authenticated manage curriculum plans" ON public.curriculum_plans;

CREATE POLICY "Staff manage curriculum plans"
  ON public.curriculum_plans FOR ALL TO authenticated
  USING (public.is_not_santri(auth.uid()))
  WITH CHECK (public.is_not_santri(auth.uid()));

-- 8. curriculum_elements
DROP POLICY IF EXISTS "Authenticated manage curriculum elements" ON public.curriculum_elements;

CREATE POLICY "Staff manage curriculum elements"
  ON public.curriculum_elements FOR ALL TO authenticated
  USING (public.is_not_santri(auth.uid()))
  WITH CHECK (public.is_not_santri(auth.uid()));

-- 9. curriculum_time_allocations
DROP POLICY IF EXISTS "Authenticated manage time allocations" ON public.curriculum_time_allocations;

CREATE POLICY "Staff manage time allocations"
  ON public.curriculum_time_allocations FOR ALL TO authenticated
  USING (public.is_not_santri(auth.uid()))
  WITH CHECK (public.is_not_santri(auth.uid()));

-- 10. curriculum_promes_entries
DROP POLICY IF EXISTS "Authenticated manage promes entries" ON public.curriculum_promes_entries;

CREATE POLICY "Staff manage promes entries"
  ON public.curriculum_promes_entries FOR ALL TO authenticated
  USING (public.is_not_santri(auth.uid()))
  WITH CHECK (public.is_not_santri(auth.uid()));

-- 11. learning_objectives
DROP POLICY IF EXISTS "Authenticated manage learning objectives" ON public.learning_objectives;

CREATE POLICY "Members view learning objectives"
  ON public.learning_objectives FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()));

CREATE POLICY "Staff insert learning objectives"
  ON public.learning_objectives FOR INSERT TO authenticated
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "Staff update learning objectives"
  ON public.learning_objectives FOR UPDATE TO authenticated
  USING (public.is_not_santri(auth.uid()))
  WITH CHECK (public.is_not_santri(auth.uid()));

CREATE POLICY "Staff delete learning objectives"
  ON public.learning_objectives FOR DELETE TO authenticated
  USING (public.is_not_santri(auth.uid()));

-- 12. profile_positions
DROP POLICY IF EXISTS "Authenticated view positions" ON public.profile_positions;

CREATE POLICY "View own or staff positions"
  ON public.profile_positions FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR user_id = auth.uid());

-- 13. incidental_attendance_events
DROP POLICY IF EXISTS "Authenticated can view events" ON public.incidental_attendance_events;

CREATE POLICY "View targeted or staff incidental events"
  ON public.incidental_attendance_events FOR SELECT TO authenticated
  USING (
    public.is_not_santri(auth.uid())
    OR (target_type = 'USERS' AND auth.uid() = ANY(target_user_ids))
    OR (target_type = 'ROLE' AND public.current_account_type() = ANY(target_roles))
    OR EXISTS (
      SELECT 1 FROM public.incidental_attendance_records r
      WHERE r.event_id = incidental_attendance_events.id
        AND r.user_id = auth.uid()
    )
  );

-- 14. academic_subjects
DROP POLICY IF EXISTS "academic_subjects_read" ON public.academic_subjects;

CREATE POLICY "academic_subjects_read"
  ON public.academic_subjects FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR is_active = true);

-- 15. attendance_sessions
DROP POLICY IF EXISTS "Authenticated can view sessions" ON public.attendance_sessions;

CREATE POLICY "Authenticated can view sessions"
  ON public.attendance_sessions FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR is_active = true);

-- 16. mutabaah_activities
DROP POLICY IF EXISTS "mutabaah_activities_read" ON public.mutabaah_activities;

CREATE POLICY "mutabaah_activities_read"
  ON public.mutabaah_activities FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR is_active = true);

-- 17. permit_categories
DROP POLICY IF EXISTS "permit_categories_read" ON public.permit_categories;

CREATE POLICY "permit_categories_read"
  ON public.permit_categories FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR is_active = true);

-- 18. violation_types
DROP POLICY IF EXISTS "violation_types_read" ON public.violation_types;

CREATE POLICY "violation_types_read"
  ON public.violation_types FOR SELECT TO authenticated
  USING (public.is_not_santri(auth.uid()) OR is_active = true);

-- 19. classes
DROP POLICY IF EXISTS "Authenticated view classes" ON public.classes;

CREATE POLICY "Members view classes"
  ON public.classes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()));

-- 20. dorms
DROP POLICY IF EXISTS "Authenticated view dorms" ON public.dorms;

CREATE POLICY "Members view dorms"
  ON public.dorms FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()));

-- 21. halaqohs
DROP POLICY IF EXISTS "Authenticated view halaqohs" ON public.halaqohs;

CREATE POLICY "Members view halaqohs"
  ON public.halaqohs FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()));

-- 22. grading_settings
DROP POLICY IF EXISTS "grading_settings_read" ON public.grading_settings;

CREATE POLICY "Members view grading settings"
  ON public.grading_settings FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()));

-- 23. class_subject_assignments
DROP POLICY IF EXISTS "class_subject_assignments_read" ON public.class_subject_assignments;

CREATE POLICY "Members view class subject assignments"
  ON public.class_subject_assignments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()));

-- 24. timetable_slots
DROP POLICY IF EXISTS "timetable_slots_read" ON public.timetable_slots;

CREATE POLICY "Members view timetable slots"
  ON public.timetable_slots FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()));