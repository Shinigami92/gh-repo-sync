import { canonicalize, ownerOf } from './compare';
import type { Ruleset, RulesetInput, RulesetRule } from './github';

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

/** A part of a ruleset that can be compared and synced on its own. */
export type RulesetPart = 'general' | 'conditions' | 'bypass_actors' | `rule:${string}`;

/**
 * Parts skipped by default: required status checks name the CI jobs of each
 * repository, so copying them would usually block merging in the target.
 */
export const DEFAULT_SKIPPED_PARTS: ReadonlyArray<RulesetPart> = ['rule:required_status_checks'];

const PART_LABELS: Readonly<Record<string, string>> = {
  general: 'Target & enforcement',
  conditions: 'Conditions (branches / tags)',
  bypass_actors: 'Bypass list',
};

const REPOSITORY_ROLES: Readonly<Record<string, string>> = {
  '1': 'read',
  '2': 'triage',
  '3': 'write',
  '4': 'maintain',
  '5': 'admin',
};

/** Shorter labels for ruleset diff paths: `rules.` is dropped, bypass actors are named. */
export function rulesetPathLabel(path: string): string {
  const bypass = path.match(/^bypass_actors\.(\w+):(.+)$/u);
  if (bypass !== null) {
    const [, type = '', id = ''] = bypass;
    const role = type === 'RepositoryRole' ? REPOSITORY_ROLES[id] : undefined;
    return `bypass ${role === undefined ? `${type} ${id}` : `${role} role`}`;
  }
  return path.startsWith('rules.') ? path.slice('rules.'.length) : path;
}

export function rulesetPartLabel(part: RulesetPart): string {
  return PART_LABELS[part] ?? part.replace(/^rule:/u, '').replaceAll('_', ' ');
}

/** The parts present in any of the given rulesets, in a stable order. */
export function rulesetParts(rulesets: ReadonlyArray<Ruleset>): RulesetPart[] {
  const rules = new Set<string>();
  for (const ruleset of rulesets) {
    for (const rule of ruleset.rules ?? []) {
      rules.add(rule.type);
    }
  }
  return [
    'general',
    'conditions',
    'bypass_actors',
    ...[...rules].toSorted((a, b) => a.localeCompare(b)).map((type): RulesetPart => `rule:${type}`),
  ];
}

/** Compare everything except the `skipped` parts. */
export function rulesetComparable(
  ruleset: Ruleset,
  skipped: ReadonlyArray<RulesetPart> = [],
): unknown {
  const rules: Record<string, unknown> = {};
  for (const rule of ruleset.rules ?? []) {
    if (skipped.includes(`rule:${rule.type}`)) {
      continue;
    }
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
  const general = skipped.includes('general');
  return canonicalize({
    target: general ? undefined : ruleset.target,
    enforcement: general ? undefined : ruleset.enforcement,
    conditions: skipped.includes('conditions') ? undefined : (ruleset.conditions ?? {}),
    rules,
    bypass_actors:
      skipped.includes('bypass_actors') || ruleset.bypass_actors === undefined
        ? undefined
        : bypassActors,
  });
}

function withoutParameters({ type, parameters }: RulesetRule): RulesetRule {
  return parameters === undefined ? { type } : { type, parameters };
}

/**
 * The ruleset to write: the `source` ruleset, except that `skipped` parts keep
 * the value of the existing `target` ruleset. When creating (no target),
 * skipped rules are left out and the other skipped parts come from the source,
 * as a ruleset without target or conditions would not apply to anything.
 */
export function rulesetInput(
  source: Ruleset,
  target?: Ruleset,
  skipped: ReadonlyArray<RulesetPart> = [],
): RulesetInput {
  const from = (part: RulesetPart): Ruleset =>
    skipped.includes(part) && target !== undefined ? target : source;
  const sourceRules = (source.rules ?? []).filter((r) => !skipped.includes(`rule:${r.type}`));
  const keptRules = (target?.rules ?? []).filter((r) => skipped.includes(`rule:${r.type}`));
  return {
    name: source.name,
    target: from('general').target,
    enforcement: from('general').enforcement,
    conditions: from('conditions').conditions ?? undefined,
    rules: [...sourceRules, ...keptRules].map((rule) => withoutParameters(rule)),
    bypass_actors: from('bypass_actors').bypass_actors,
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
