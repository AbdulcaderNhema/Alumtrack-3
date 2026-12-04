import { useMemo } from "react";

import { MultiFilterSelect } from "@/components/multi-filter-select";
import {
  COLLEGE_OPTIONS,
  COURSE_OPTIONS,
  canonicalCollege,
  canonicalCourse,
  coursesForCollege,
  resolveCollege,
  sameCourse,
} from "@/lib/msu-colleges";

/** Bidirectional cascading multi-select for colleges and courses. */
export function MultiCollegeCourseSelect({
  colleges,
  courses,
  onCollegesChange,
  onCoursesChange,
  stacked = false,
  bare = false,
  compact = false,
}: {
  colleges: string[];
  courses: string[];
  onCollegesChange: (next: string[]) => void;
  onCoursesChange: (next: string[]) => void;
  /** Keep the two controls in a single vertical column (Search Alumni sidebar). */
  stacked?: boolean;
  /** Render the two controls without a wrapper so a parent grid can place them. */
  bare?: boolean;
  compact?: boolean;
}) {
  const courseOptions = useMemo(() => {
    if (colleges.length === 0) return COURSE_OPTIONS;
    const allowed = new Set<string>();
    for (const college of colleges) {
      for (const course of coursesForCollege(college)) allowed.add(course);
    }
    return COURSE_OPTIONS.filter((course) => allowed.has(course) || [...allowed].some((item) => sameCourse(item, course)));
  }, [colleges]);

  const handleColleges = (next: string[]) => {
    const canonicalNext = next.map(canonicalCollege);
    onCollegesChange(canonicalNext);
    const allowed = new Set<string>();
    if (canonicalNext.length === 0) {
      COURSE_OPTIONS.forEach((course) => allowed.add(course));
    } else {
      canonicalNext.forEach((college) =>
        coursesForCollege(college).forEach((course) => allowed.add(course)),
      );
    }
    const stillValid = courses.filter((course) =>
      [...allowed].some((allowedCourse) => sameCourse(allowedCourse, course)),
    );
    if (stillValid.length !== courses.length) onCoursesChange(stillValid.map(canonicalCourse));
  };

  const controls = (
    <>
      <MultiFilterSelect
        placeholder="All colleges"
        options={[...COLLEGE_OPTIONS]}
        value={colleges.map((college) => resolveCollege(college)?.label ?? "").filter(Boolean)}
        onChange={handleColleges}
        allLabel="All colleges"
        compact={compact}
      />
      <MultiFilterSelect
        placeholder="All courses"
        options={courseOptions}
        value={courses.map(canonicalCourse).filter((course) => COURSE_OPTIONS.includes(course))}
        onChange={(next) => onCoursesChange(next.map(canonicalCourse))}
        allLabel="All courses"
        compact={compact}
      />
    </>
  );

  if (bare) return controls;

  return (
    <div
      className={
        stacked ? "grid min-w-0 grid-cols-1 gap-3" : "grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2"
      }
    >
      {controls}
    </div>
  );
}
