type Candidate = { id: string; distance: number };

export function chooseAttendanceMatch(candidates: Candidate[]): Candidate | undefined {
  const byId = new Map<string, Candidate>();
  for (const candidate of candidates) {
    if (!Number.isFinite(candidate.distance) || candidate.distance < 0) continue;
    const previous = byId.get(candidate.id);
    if (!previous || candidate.distance < previous.distance) byId.set(candidate.id, candidate);
  }
  const [best, second] = [...byId.values()].sort((a, b) => a.distance - b.distance);
  if (!best || best.distance > 0.5) return;
  if (second && second.distance - best.distance < 0.05) return;
  return best;
}
