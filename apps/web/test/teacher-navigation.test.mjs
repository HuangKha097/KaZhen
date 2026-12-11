import assert from "node:assert/strict";
import test from "node:test";
import { teacherSection, validTeacherPath } from "../app/workspace-navigation.ts";

test("teacher bookmarks accept legacy names and numeric tabs", () => {
  for (const [index, section] of ["lessons", "classes", "audio", "challenges", "open-activities"].entries()) {
    assert.equal(teacherSection(String(index)), section);
    assert.equal(teacherSection(section), section);
    assert.equal(validTeacherPath([section]), true);
  }
  assert.equal(teacherSection(null), "lessons");
});

test("only supported module and authoring screen combinations resolve", () => {
  for (const path of [
    "lessons/new", "lessons/pdf", "lessons/id/practice", "lessons/id/edit", "lessons/id/results",
    "classes/id/members", "challenges/new/pdf", "challenges/new/preview",
    "challenges/id/leaderboard", "open-activities/id/grade",
  ]) assert.equal(validTeacherPath(path.split("/")), true, path);
  for (const path of [
    "other", "2", "audio/new", "classes/id", "classes/id/grade", "challenges/new/leaderboard",
    "lessons/new/details", "lessons/id/practice/unknown", "open-activities/id/results",
  ]) assert.equal(validTeacherPath(path.split("/")), false, path);
});
