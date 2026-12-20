import { canonicalize, ownerOf } from './compare';
import type { Ruleset, RulesetInput } from './github';

export function isRepositoryRuleset(ruleset: Ruleset): boolean {
  return ruleset.source_type === 'Repository';
}

/**
 * Repository rulesets are matched by name across repositories, inherited
 * (organization/enterprise) rulesets by their source and name.
 */
export function rulesetKey(ruleset: Ruleset): string {
  return isRepositoryRuleset(ruleset)
    ? `repo:${ruleset.name}`
    : `${ruleset.source_type}:${ruleset.source}:${ruleset.name}`;
}

export function rulesetComparable(ruleset: Ruleset): unknown {
  const rules: Record<string, unknown> = {};
  for (const rule of ruleset.rules ?? []) {
    let key = rule.type;
    for (let n = 2; key in rules; n++) {
      key = `${rule.type}#${n}`;
    }
    rules[key] = rule.parameters ?? {};
  }
  const bypassActors: Record<string, string> = {};
  for (const actor of ruleset.bypass_actors ?? []) {
    bypassActors[`${actor.actor_type}:${actor.actor_id ?? '-'}`] = actor.bypass_mode;
  }
  return canonicalize({
    target: ruleset.target,
    enforcement: ruleset.enforcement,
    conditions: ruleset.conditions ?? {},
    rules,
    bypass_actors: ruleset.bypass_actors ? bypassActors : undefined,
  });
}

export function rulesetInput(ruleset: Ruleset): RulesetInput {
  return {
    name: ruleset.name,
    target: ruleset.target,
    enforcement: ruleset.enforcement,
    conditions: ruleset.conditions ?? undefined,
    rules: ruleset.rules?.map(({ type, parameters }) =>
      parameters === undefined ? { type } : { type, parameters },
    ),
    bypass_actors: ruleset.bypass_actors,
  };
}

export function rulesetWarnings(
  ruleset: Ruleset,
  sourceRepo: string,
  targetRepo: string,
): string[] {
  const warnings: string[] = [];
  const crossOwner = ownerOf(sourceRepo).toLowerCase() !== ownerOf(targetRepo).toLowerCase();
  if (crossOwner && ruleset.bypass_actors?.some((a) => a.actor_type === 'Team') === true) {
    warnings.push(`Team bypass actors refer to teams of ${ownerOf(sourceRepo)}.`);
  }
  if (ruleset.bypass_actors === undefined) {
    warnings.push(
      'Bypass actors of the source are not visible with this token and are not copied.',
    );
  }
  const types = new Set(ruleset.rules?.map((r) => r.type));
  if (types.has('workflows')) {
    warnings.push('The "workflows" rule references workflow files by repository id.');
  }
  if (types.has('required_deployments')) {
    warnings.push('Required deployment environments must exist in the target repository.');
  }
  return warnings;
}
