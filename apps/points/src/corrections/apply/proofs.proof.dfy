// spec/points/corrections.md, "A historical source retains its original carrier and every successor"
// Relabelling maps equal labels to equal labels, so candidates already joined stay joined when two components merge.

lemma relabeledKeepsEquality(labels: seq<int>, from: int, to: int, a: int, b: int)
  requires 0 <= a < |labels| && 0 <= b < |labels|
  requires labels[a] == labels[b]
  ensures relabeled(labels, from, to)[a] == relabeled(labels, from, to)[b]
{
}

lemma relabeledJoins(labels: seq<int>, a: int, b: int)
  requires 0 <= a < |labels| && 0 <= b < |labels|
  ensures relabeled(labels, labels[a], labels[b])[a] == relabeled(labels, labels[a], labels[b])[b]
{
}

lemma clashesBeforeExists(commits: seq<int>, paths: seq<int>, j: int, count: int)
  requires |commits| == |paths|
  requires 0 <= j < |commits| && 0 <= count <= |commits|
  ensures clashesBefore(commits, paths, j, count) == exists b :: 0 <= b < count && clash(commits, paths, j, b)
{
  if count > 0 {
    clashesBeforeExists(commits, paths, j, count - 1);
  }
}

lemma planClashesExists(owners: seq<int>, commits: seq<int>, paths: seq<int>, plan: int, count: int)
  requires |owners| == |commits| && |commits| == |paths|
  requires 0 <= count <= |owners|
  ensures planClashes(owners, commits, paths, plan, count) == exists a :: 0 <= a < count && owners[a] == plan && clashesBefore(commits, paths, a, |commits|)
{
  if count > 0 {
    planClashesExists(owners, commits, paths, plan, count - 1);
  }
}
